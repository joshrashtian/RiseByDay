import { HevyError, type Workout } from "hevy-javascript";
import { getHevyClient } from "@/features/integrations/hevy/hevyStore";
import { selectHevyApiKey, useIntegrationsConfigStore } from "@/features/integrations/integrationsConfigStore";
import { useEffect, useMemo, useState } from "react";
import { FaDumbbell } from "react-icons/fa6";
import { motion } from "framer-motion";


const isSameDay = (iso: string | undefined, date: Date) => {
  if (!iso) return false;
  const d = new Date(iso);
  return (
    d.getFullYear() === date.getFullYear() &&
    d.getMonth() === date.getMonth() &&
    d.getDate() === date.getDate()
  );
};

const HevyWidget = ({ date, onActiveChange }: { date: Date, onActiveChange: (e: boolean) => void }) => {
  const apiKey = useIntegrationsConfigStore(selectHevyApiKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hevy = useMemo(() => getHevyClient(), [apiKey]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [error, setError] = useState<string | null>(null);
  const dayKey = date.toDateString();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!hevy) return;
    let cancelled = false;


    async function getWorkouts() {
      if (!hevy) return;
      setIsLoading(true);
      try {
        const res = await hevy.getWorkouts(1, 10);
        if (cancelled) return;
        setWorkouts(
          (res.workouts ?? []).filter((w) => isSameDay(w.start_time, date)),
        );
        setIsLoading(false);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof HevyError ? `Hevy error ${err.status}` : String(err),
        );
        setIsLoading(false);
      }
    }

    getWorkouts();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hevy, dayKey]);

  useEffect(() => {
      if (workouts !== null) onActiveChange?.(workouts.length > 0)
    }, [workouts, onActiveChange])

  if (isLoading) return;
  if (!hevy) return <p>Add your Hevy API key in Settings → Hevy to show workouts.</p>;

  if (error) return;
  if (workouts.length === 0) return;

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="col-span-1 h-36 bg-zinc-200/50 flex flex-col justify-between p-5 rounded-2xl"
    >
      <FaDumbbell className="text-3xl"/>
      {workouts.map((w) => {
        const exercises = w.exercises ?? [];
        const sets = exercises.reduce((sum, e) => sum + (e.sets?.length ?? 0), 0);
        return (
          <div key={w.id}>
            <p>
              {exercises.length} {exercises.length === 1 ? "exercise" : "exercises"},{" "}
              {sets} {sets === 1 ? "set" : "sets"}
            </p>
            <p className="font-bold text-xl">{w.title}</p>
          </div>
        );
      })}
    </motion.div>
  );
};

export default HevyWidget;
