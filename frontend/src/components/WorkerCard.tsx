import { Star, Briefcase, MapPin, CheckCircle } from "lucide-react";

// ---------------------------------------------------------------------------
// Types aligned with backend serializers.js workerCard()
// ---------------------------------------------------------------------------

export interface WorkerUser {
  id: string;
  name: string;
  avatarUrl: string | null;
  isVerified: boolean;
  college: { id: string; name: string; city: string } | null;
  department: string | null;
  year: number | null;
  isDemo: boolean;
}

export interface WorkerSkill {
  name: string;
  slug: string;
  level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
  yearsExperience: number;
}

export interface WorkerService {
  id: string;
  title: string;
  price: { amount: number; currency: string; type: string } | null;
  category: { name: string; slug: string } | null;
  stats: { requests?: number; avgRating?: number } | null;
}

export interface WorkerStats {
  avgRating: number;
  reviewCount: number;
  completedJobs: number;
  completionRate: number;
  responseRate: number;
  avgResponseMinutes: number;
}

export interface WorkerMatch {
  score: number;
  reasons: string[];
  breakdown: Record<string, number> | null;
}

export interface WorkerCardData {
  id: string;
  user: WorkerUser;
  profileId: string | null;
  headline: string | null;
  skills: WorkerSkill[];
  stats: WorkerStats;
  topService: WorkerService | null;
  rateRange: { min: number; max: number; currency: string } | null;
  isOpenToWork: boolean;
  match?: WorkerMatch;
}

function Avatar({ user }: { user: WorkerUser }) {
  const initials = user.name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  if (user.avatarUrl) {
    return (
      <img
        src={user.avatarUrl}
        alt={user.name}
        className="w-12 h-12 rounded-full object-cover shrink-0"
        style={{ border: "var(--rule-hair) solid var(--color-rule)" }}
      />
    );
  }

  return (
    <div
      className="w-12 h-12 rounded-full flex items-center justify-center font-semibold text-sm shrink-0"
      style={{
        background: "var(--color-paper-3)",
        color: "var(--color-ink)",
        border: "var(--rule-hair) solid var(--color-rule)",
      }}
    >
      {initials}
    </div>
  );
}

interface WorkerCardProps {
  worker: WorkerCardData;
  onClick?: (workerId: string) => void;
  compact?: boolean;
  className?: string;
}

export function WorkerCard({ worker, onClick, compact = false, className = "" }: WorkerCardProps) {
  const { user, stats, skills, topService, match, headline, rateRange, isOpenToWork } = worker;

  const hasMatch = match !== undefined && match.score > 0;
  const hasReasons = hasMatch && Array.isArray(match.reasons) && match.reasons.length > 0;
  const hasRate = rateRange && rateRange.min > 0;

  function handleClick() {
    onClick?.(worker.id);
  }

  return (
    <article
      onClick={handleClick}
      className={[
        "sh-card flex flex-col justify-between gap-4",
        onClick ? "cursor-pointer" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="space-y-4">
        {/* Header row: avatar + identity + open state */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Avatar user={user} />

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="font-semibold text-base truncate" style={{ color: "var(--color-ink)" }}>
                  {user.name}
                </h3>
                {user.isVerified && (
                  <CheckCircle
                    size={15}
                    aria-label="Verified"
                    className="shrink-0"
                    style={{ color: "var(--color-accent)" }}
                  />
                )}
              </div>

              {headline && (
                <p className="text-sm truncate mt-0.5" style={{ color: "var(--color-ink-2)" }}>
                  {headline}
                </p>
              )}

              {user.college && (
                <p className="flex items-center gap-1 text-xs mt-1 truncate" style={{ color: "var(--color-muted)" }}>
                  <MapPin size={12} aria-hidden="true" className="shrink-0" />
                  <span>{user.college.name}</span>
                </p>
              )}
            </div>
          </div>

          {isOpenToWork && <span className="tag tag--in shrink-0">Open</span>}
        </div>

        {/* Metrics row */}
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-xs"
          style={{
            borderTop: "var(--rule-hair) solid var(--color-rule-2)",
            borderBottom: "var(--rule-hair) solid var(--color-rule-2)",
            color: "var(--color-ink-2)",
          }}
        >
          <span className="inline-flex items-center gap-1 sh-mono-num">
            <Star size={13} aria-hidden="true" style={{ color: "var(--color-ink)" }} />
            <strong style={{ color: "var(--color-ink)" }}>
              {stats.avgRating > 0 ? stats.avgRating.toFixed(1) : "New"}
            </strong>
          </span>

          <span className="inline-flex items-center gap-1 sh-mono-num">
            <Briefcase size={13} aria-hidden="true" style={{ color: "var(--color-muted)" }} />
            <span>
              {stats.completedJobs} {stats.completedJobs === 1 ? "job" : "jobs"}
            </span>
          </span>

          {hasRate && (
            <span className="sh-mono-num font-semibold" style={{ color: "var(--color-ink)" }}>
              {rateRange.currency === "INR" ? "₹" : rateRange.currency}
              {rateRange.min.toLocaleString()}
              {rateRange.max > rateRange.min ? `–${rateRange.max.toLocaleString()}` : ""}/hr
            </span>
          )}
        </div>

        {/* Skills */}
        {skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {skills.slice(0, 5).map((skill) => (
              <span key={skill.slug} className="tag tag--out">
                {skill.name}
              </span>
            ))}
          </div>
        )}

        {/* Top service */}
        {topService && (
          <div className="flex items-baseline justify-between gap-3 pt-1">
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate" style={{ color: "var(--color-ink)" }}>
                {topService.title}
              </p>
              {topService.category && (
                <p className="text-xs truncate" style={{ color: "var(--color-muted)" }}>
                  {topService.category.name}
                </p>
              )}
            </div>
            {topService.price && topService.price.amount > 0 && (
              <span className="sh-mono-num text-sm font-semibold shrink-0" style={{ color: "var(--color-ink)" }}>
                {topService.price.currency === "INR" ? "₹" : topService.price.currency}
                {topService.price.amount.toLocaleString()}
              </span>
            )}
          </div>
        )}

        {/* Match score */}
        {hasMatch && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: "var(--color-muted)" }}>Match score</span>
              <span className="tag tag--in sh-mono-num">{match.score}%</span>
            </div>
            {!compact && hasReasons && (
              <ul className="space-y-1 text-xs" style={{ color: "var(--color-ink-2)" }}>
                {match.reasons.slice(0, 2).map((reason, i) => (
                  <li key={i}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {onClick && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleClick();
          }}
          className="btn w-full"
        >
          View profile
        </button>
      )}
    </article>
  );
}

export default WorkerCard;
