import { CALENDAR_DENSITIES, type CalendarDensity } from '@/lib/calendarDensity';
import { useSettingsStore } from '@/stores/settingsStore';
import Container from '@/ui/settings/Container'
import SettingsHeader from '@/ui/settings/Header';
import OptionSelect from '@/ui/settings/OptionSelect';
import { IoSwapVertical } from 'react-icons/io5'

const DENSITY_COPY: Record<
  CalendarDensity,
  { label: string; description: string }
> = {
  compact: { label: "Compact", description: "See most of the day at once." },
  comfortable: { label: "Comfortable", description: "A balanced default." },
  spacious: { label: "Spacious", description: "Taller hours, more detail." },
};

const CalendarSettings = () => {
  const calendarDensity = useSettingsStore((s) => s.calendarDensity);
  const setCalendarDensity = useSettingsStore((s) => s.setCalendarDensity);
  return (
    <div className="space-y-5">
      <SettingsHeader>
        <div>
          <SettingsHeader.Title>Calendar</SettingsHeader.Title>
          <SettingsHeader.Subtitle>
            Settings for the Calendar Aspect of RiseByDay.
          </SettingsHeader.Subtitle>
        </div>
      </SettingsHeader>

      <Container>
        <Container.Header heading="Vertical Spacing" icon={<IoSwapVertical />} />
        <Container.Body className="space-y-3 px-4 py-4">
          <OptionSelect
            options={CALENDAR_DENSITIES.map((density) => ({
              title: DENSITY_COPY[density].label,
              subtitle: DENSITY_COPY[density].description,
              selected: calendarDensity === density,
              onSelect: () => setCalendarDensity(density),
            }))}
          />
          <p className="text-[11px] leading-snug text-muted">
            How tall each hour is in the Week and 3-Day calendar views.
          </p>
        </Container.Body>
      </Container>
    </div>
  )
}

export default CalendarSettings
