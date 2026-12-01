//! Downloads a Canvas calendar feed (`.ics`) for the frontend.
//!
//! Canvas feed links don't send CORS headers, so the webview can't fetch them
//! itself. This command is deliberately narrow: it only fetches URLs shaped like
//! `https://<host>/feeds/calendars/<token>.ics`, so a compromised webview can't
//! turn it into a general-purpose fetch.
//!
//! Guards, in order:
//! 1. URL shape — https only, default port, no credentials, a domain name (not
//!    an IP literal), and the `/feeds/calendars/….ics` path.
//! 2. Public address — the host is resolved here and every address must be
//!    public (no loopback, private, link-local, …). The validated address is
//!    pinned into the client, so a second DNS lookup can't swap it out.
//! 3. No redirects — a redirect could point anywhere, so it's an error.
//! 4. Limits — 15 s total timeout and a 5 MB body cap enforced while streaming.
//! 5. Content — the body must be UTF-8 and start with `BEGIN:VCALENDAR`.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::time::Duration;

use reqwest::{header, redirect, StatusCode, Url};
use serde::Serialize;

const FEED_PATH_PREFIX: &str = "/feeds/calendars/";
const MAX_FEED_BYTES: usize = 5 * 1024 * 1024;
const TOTAL_TIMEOUT: Duration = Duration::from_secs(15);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CanvasFeedErrorKind {
    /// The link isn't a Canvas feed link.
    InvalidUrl,
    /// The host resolves to a local or private address.
    BlockedHost,
    /// 401/403 — the feed link was reset or revoked.
    Unauthorized,
    /// 404/410 — the feed no longer exists.
    NotFound,
    /// Any other non-success status, including redirects.
    Http,
    /// The response exceeded `MAX_FEED_BYTES`.
    TooLarge,
    /// The body isn't an iCalendar file (e.g. an HTML login page).
    NotCalendar,
    /// DNS, connection, TLS or timeout failure.
    Network,
}

/// Serialised to the frontend as `{ kind, message }`.
#[derive(Debug, Serialize)]
pub struct CanvasFeedError {
    kind: CanvasFeedErrorKind,
    message: String,
}

impl CanvasFeedError {
    fn new(kind: CanvasFeedErrorKind, message: impl Into<String>) -> Self {
        Self { kind, message: message.into() }
    }

    fn invalid(message: impl Into<String>) -> Self {
        Self::new(CanvasFeedErrorKind::InvalidUrl, message)
    }

    fn network(error: reqwest::Error) -> Self {
        let message = if error.is_timeout() {
            "Canvas took too long to respond.".to_owned()
        } else {
            format!("Couldn't reach Canvas: {error}")
        };
        Self::new(CanvasFeedErrorKind::Network, message)
    }
}

/// Fetches the feed and returns the raw `.ics` text.
#[tauri::command]
pub async fn fetch_canvas_feed(url: String) -> Result<String, CanvasFeedError> {
    let url = validate_feed_url(&url)?;
    let host = url
        .host_str()
        .ok_or_else(|| CanvasFeedError::invalid("The feed link has no host."))?
        .to_owned();
    let addr = resolve_public_addr(&host).await?;

    let client = reqwest::Client::builder()
        .redirect(redirect::Policy::none())
        .timeout(TOTAL_TIMEOUT)
        .connect_timeout(CONNECT_TIMEOUT)
        // Pin the address we just checked so reqwest doesn't resolve again.
        .resolve(&host, addr)
        .user_agent(concat!("RiseByDay/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(CanvasFeedError::network)?;

    let mut response = client
        .get(url)
        .header(header::ACCEPT, "text/calendar")
        .send()
        .await
        .map_err(CanvasFeedError::network)?;

    check_status(response.status())?;

    if response
        .content_length()
        .is_some_and(|len| len > MAX_FEED_BYTES as u64)
    {
        return Err(too_large());
    }

    // Content-Length can lie or be absent, so the cap is enforced per chunk.
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(CanvasFeedError::network)? {
        if body.len() + chunk.len() > MAX_FEED_BYTES {
            return Err(too_large());
        }
        body.extend_from_slice(&chunk);
    }

    let text = String::from_utf8(body).map_err(|_| not_calendar())?;
    let start = text.trim_start_matches('\u{feff}').trim_start();
    if !start.starts_with("BEGIN:VCALENDAR") {
        return Err(not_calendar());
    }

    Ok(text)
}

fn validate_feed_url(raw: &str) -> Result<Url, CanvasFeedError> {
    let url = Url::parse(raw.trim())
        .map_err(|_| CanvasFeedError::invalid("That doesn't look like a link."))?;

    if url.scheme() != "https" {
        return Err(CanvasFeedError::invalid("The feed link must start with https://."));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(CanvasFeedError::invalid("The feed link can't contain a username or password."));
    }
    // `Url::port` is `None` when the port is the scheme default (443).
    if url.port().is_some() {
        return Err(CanvasFeedError::invalid("The feed link can't use a custom port."));
    }

    let host = url.host_str().unwrap_or_default();
    if host.is_empty()
        || host.starts_with('[')
        || host.parse::<Ipv4Addr>().is_ok()
        || host.eq_ignore_ascii_case("localhost")
    {
        return Err(CanvasFeedError::invalid(
            "The feed link must use your school's Canvas domain.",
        ));
    }

    let path = url.path();
    let token = path.strip_prefix(FEED_PATH_PREFIX).unwrap_or_default();
    if token.len() <= ".ics".len() || !token.ends_with(".ics") || token.contains('/') {
        return Err(CanvasFeedError::invalid(
            "That's not a calendar feed link. In Canvas, open Calendar → Calendar Feed and copy the link there.",
        ));
    }

    Ok(url)
}

/// Resolves `host` and returns an address only if every result is public.
/// Rejecting on *any* non-public result stops split answers from sneaking a
/// private address in.
async fn resolve_public_addr(host: &str) -> Result<SocketAddr, CanvasFeedError> {
    let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host, 443))
        .await
        .map_err(|e| {
            CanvasFeedError::new(
                CanvasFeedErrorKind::Network,
                format!("Couldn't look up {host}: {e}"),
            )
        })?
        .collect();

    if addrs.is_empty() {
        return Err(CanvasFeedError::new(
            CanvasFeedErrorKind::Network,
            format!("Couldn't look up {host}."),
        ));
    }
    if addrs.iter().any(|addr| !is_public_ip(addr.ip())) {
        return Err(CanvasFeedError::new(
            CanvasFeedErrorKind::BlockedHost,
            "That feed link points to a local or private network address.",
        ));
    }

    Ok(addrs[0])
}

fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_public_v4(v4),
        IpAddr::V6(v6) => is_public_v6(v6),
    }
}

fn is_public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    let shared_cgnat = a == 100 && (b & 0xC0) == 64; // 100.64.0.0/10
    let this_network = a == 0; // 0.0.0.0/8
    !(ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_documentation()
        || shared_cgnat
        || this_network)
}

fn is_public_v6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_public_v4(v4);
    }
    !(ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || ip.is_unique_local()
        || ip.is_unicast_link_local())
}

fn check_status(status: StatusCode) -> Result<(), CanvasFeedError> {
    use CanvasFeedErrorKind as Kind;
    match status {
        s if s.is_success() => Ok(()),
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => Err(CanvasFeedError::new(
            Kind::Unauthorized,
            "Canvas rejected the feed link. It may have been reset — paste a new one.",
        )),
        StatusCode::NOT_FOUND | StatusCode::GONE => Err(CanvasFeedError::new(
            Kind::NotFound,
            "Canvas couldn't find this feed. Paste a new link from Calendar → Calendar Feed.",
        )),
        s if s.is_redirection() => Err(CanvasFeedError::new(
            Kind::Http,
            "Canvas redirected the feed link, which isn't allowed. Copy the link again from Canvas.",
        )),
        s => Err(CanvasFeedError::new(
            Kind::Http,
            format!("Canvas responded with an error ({s})."),
        )),
    }
}

fn too_large() -> CanvasFeedError {
    CanvasFeedError::new(
        CanvasFeedErrorKind::TooLarge,
        format!("The feed is larger than {} MB.", MAX_FEED_BYTES / (1024 * 1024)),
    )
}

fn not_calendar() -> CanvasFeedError {
    CanvasFeedError::new(
        CanvasFeedErrorKind::NotCalendar,
        "Canvas didn't return a calendar file. Check that the link is your Calendar Feed link.",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_feed_links() {
        for url in [
            "https://school.instructure.com/feeds/calendars/user_abc123.ics",
            "https://canvas.school.edu/feeds/calendars/user_abc123.ics",
            "  https://school.instructure.com/feeds/calendars/user_abc123.ics  ",
        ] {
            assert!(validate_feed_url(url).is_ok(), "{url}");
        }
    }

    #[test]
    fn rejects_non_feed_links() {
        for url in [
            "http://school.instructure.com/feeds/calendars/user_abc.ics",
            "https://school.instructure.com/courses/123",
            "https://school.instructure.com/feeds/calendars/.ics",
            "https://school.instructure.com/feeds/calendars/a/b.ics",
            "https://school.instructure.com:8443/feeds/calendars/user_abc.ics",
            "https://user:pass@school.instructure.com/feeds/calendars/user_abc.ics",
            "https://127.0.0.1/feeds/calendars/user_abc.ics",
            "https://[::1]/feeds/calendars/user_abc.ics",
            "https://localhost/feeds/calendars/user_abc.ics",
            "file:///etc/passwd",
            "not a url",
        ] {
            assert!(validate_feed_url(url).is_err(), "{url}");
        }
    }

    #[test]
    fn classifies_addresses() {
        for ip in ["10.0.0.1", "192.168.1.1", "172.16.0.1", "127.0.0.1", "169.254.169.254", "100.64.0.1", "0.1.2.3", "::1", "fe80::1", "fd00::1", "::ffff:192.168.1.1"] {
            assert!(!is_public_ip(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["1.1.1.1", "34.200.10.5", "2606:4700::1111"] {
            assert!(is_public_ip(ip.parse().unwrap()), "{ip}");
        }
    }
}
