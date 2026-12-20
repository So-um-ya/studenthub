import { Star, Briefcase, MapPin, TrendingUp, Info, CheckCircle } from "lucide-react";

// ---------------------------------------------------------------------------
// Types aligned with backend serializers.js  workerCard()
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const LEVEL_COLORS: Record<WorkerSkill["level"], string> = {
  BEGINNER: "bg-slate-100 text-slate-600",
  INTERMEDIATE: "bg-blue-100 text-blue-700",
  ADVANCED: "bg-indigo-100 text-indigo-700",
  EXPERT: "bg-purple-100 text-purple-700",
};

function matchScoreColor(score: number): string {
  if (score >= 80) return "text-emerald-600 bg-emerald-50 border-emerald-200";
  if (score >= 60) return "text-blue-600 bg-blue-50 border-blue-200";
  if (score >= 40) return "text-amber-600 bg-amber-50 border-amber-200";
  return "text-slate-500 bg-slate-50 border-slate-200";
}

function StarRating({ rating, count }: { rating: number; count: number }) {
  const full = Math.floor(rating);
  const half = rating - full >= 0.5;
  const empty = 5 - full - (half ? 1 : 0);

  return (
    <span className="flex items-center gap-1">
      <span className="flex items-center gap-0.5">
        {Array.from({ length: full }).map((_, i) => (
          <Star key={`f-${i}`} size={13} className="fill-amber-400 text-amber-400" />
        ))}
        {half && (
          <span className="relative inline-block w-[13px] h-[13px]">
            <Star size={13} className="text-slate-200 fill-slate-200 absolute inset-0" />
            <span className="absolute inset-0 overflow-hidden w-1/2">
              <Star size={13} className="fill-amber-400 text-amber-400" />
            </span>
          </span>
        )}
        {Array.from({ length: empty }).map((_, i) => (
          <Star key={`e-${i}`} size={13} className="text-slate-200 fill-slate-200" />
        ))}
      </span>
      <span className="text-xs text-slate-500 font-medium">
        {rating > 0 ? rating.toFixed(1) : "—"}
        {count > 0 && <span className="text-slate-400"> ({count})</span>}
      </span>
    </span>
  );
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
        className="w-14 h-14 rounded-full object-cover ring-2 ring-white shadow-sm flex-shrink-0"
      />
    );
  }

  return (
    <div className="w-14 h-14 rounded-full bg-gradient-to-br from-indigo-400 to-purple-500 flex items-center justify-center text-white font-semibold text-lg flex-shrink-0 ring-2 ring-white shadow-sm">
      {initials}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface WorkerCardProps {
  worker: WorkerCardData;
  /** Called when the card or CTA is clicked */
  onClick?: (workerId: string) => void;
  /** Render a compact version without "Why this worker?" block */
  compact?: boolean;
  className?: string;
}

export function WorkerCard({ worker, onClick, compact = false, className = "" }: WorkerCardProps) {
  const { user, stats, skills, topService, match, headline, rateRange, isOpenToWork } = worker;

  const hasMatch = match !== undefined && match.score > 0;
  const hasReasons = hasMatch && Array.isArray(match.reasons) && match.reasons.length > 0;

  function handleClick() {
    onClick?.(worker.id);
  }

  return (
    <article
      onClick={handleClick}
      className={[
        "group relative bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md",
        "transition-all duration-200 hover:-translate-y-0.5 overflow-hidden",
        onClick ? "cursor-pointer" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Availability badge */}
      {isOpenToWork && (
        <span className="absolute top-3 right-3 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Open
        </span>
      )}

      <div className="p-5">
        {/* Header row: avatar + identity */}
        <div className="flex items-start gap-3 pr-16">
          <Avatar user={user} />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="font-semibold text-slate-900 truncate text-base leading-tight group-hover:text-indigo-600 transition-colors">
                {user.name}
              </h3>
              {user.isVerified && (
                <CheckCircle size={14} className="text-indigo-500 flex-shrink-0" aria-label="Verified" />
              )}
            </div>

            {headline && (
              <p className="text-sm text-slate-500 mt-0.5 truncate leading-snug">{headline}</p>
            )}

            {/* College + department */}
            {user.college && (
              <div className="flex items-center gap-1 mt-1">
                <MapPin size={11} className="text-slate-400 flex-shrink-0" />
                <span className="text-xs text-slate-500 truncate">
                  {user.college.name}
                  {user.department && <span className="text-slate-400"> &middot; {user.department}</span>}
                  {user.year && <span className="text-slate-400"> &middot; Y{user.year}</span>}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Rating + completed jobs */}
        <div className="mt-3 flex items-center gap-3">
          <StarRating rating={stats.avgRating} count={stats.reviewCount} />
          <span className="text-slate-300">|</span>
          <span className="flex items-center gap-1 text-xs text-slate-500">
            <Briefcase size={12} className="text-slate-400" />
            <strong className="text-slate-700 font-semibold">{stats.completedJobs}</strong>
            {stats.completedJobs === 1 ? " job" : " jobs"}
          </span>
          {rateRange && (
            <>
              <span className="text-slate-300">|</span>
              <span className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">
                  {rateRange.currency === "INR" ? "₹" : rateRange.currency}
                  {rateRange.min.toLocaleString()}
                </span>
                {rateRange.max > rateRange.min && (
                  <span className="text-slate-400">–{rateRange.max.toLocaleString()}</span>
                )}
                <span className="text-slate-400">/hr</span>
              </span>
            </>
          )}
        </div>

        {/* Skills pills */}
        {skills.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {skills.slice(0, 6).map((skill) => (
              <span
                key={skill.slug}
                className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${LEVEL_COLORS[skill.level]}`}
              >
                {skill.name}
              </span>
            ))}
            {skills.length > 6 && (
              <span className="text-xs text-slate-400 self-center">+{skills.length - 6} more</span>
            )}
          </div>
        )}

        {/* Top service */}
        {topService && (
          <div className="mt-3 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                Top Service
              </p>
              <p className="text-sm font-medium text-slate-800 truncate">{topService.title}</p>
              {topService.category && (
                <p className="text-xs text-slate-400 truncate">{topService.category.name}</p>
              )}
            </div>
            {topService.price && topService.price.amount > 0 && (
              <div className="flex-shrink-0 text-right">
                <p className="text-xs text-slate-400 leading-none mb-0.5">from</p>
                <p className="text-base font-bold text-indigo-600 leading-none">
                  {topService.price.currency === "INR" ? "₹" : topService.price.currency}
                  {topService.price.amount.toLocaleString()}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Match score indicator */}
        {hasMatch && (
          <div className="mt-3 flex items-center gap-2">
            <TrendingUp size={14} className="text-slate-400 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-slate-600">Match score</span>
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-full border ${matchScoreColor(match.score)}`}
                >
                  {match.score}%
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    match.score >= 80
                      ? "bg-emerald-500"
                      : match.score >= 60
                      ? "bg-blue-500"
                      : match.score >= 40
                      ? "bg-amber-400"
                      : "bg-slate-400"
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, match.score))}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* "Why this worker?" reasons */}
        {!compact && hasReasons && (
          <div className="mt-3 rounded-xl bg-indigo-50 border border-indigo-100 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-600 mb-1.5">
              <Info size={11} />
              Why this worker?
            </p>
            <ul className="space-y-1">
              {match.reasons.slice(0, 3).map((reason, i) => (
                <li key={i} className="flex items-start gap-1.5 text-xs text-indigo-800">
                  <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-indigo-400 flex-shrink-0" />
                  {reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Footer action */}
      {onClick && (
        <div className="px-5 pb-4 pt-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleClick();
            }}
            className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-semibold py-2 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            View Profile
          </button>
        </div>
      )}
    </article>
  );
}

export default WorkerCard;
