import { Star, Clock, DollarSign, CheckCircle, Calendar } from "lucide-react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: Parameters<typeof clsx>) {
  return twMerge(clsx(inputs));
}

export type PricingType = "hourly" | "fixed";

export interface Worker {
  id: string;
  name: string;
  avatarUrl?: string;
  rating: number;
  reviewCount: number;
}

export interface ServiceCardProps {
  id: string;
  title: string;
  description: string;
  price: number;
  pricingType: PricingType;
  skills: string[];
  worker: Worker;
  /** ISO date string or human-readable label, e.g. "Available now" */
  availability: string;
  isAvailableNow?: boolean;
  /** Called when the "Request Service" button is clicked */
  onRequest?: (serviceId: string) => void;
  className?: string;
}

const MAX_DESCRIPTION_CHARS = 120;
const MAX_VISIBLE_SKILLS = 4;

function Avatar({ worker }: { worker: Worker }) {
  if (worker.avatarUrl) {
    return (
      <img
        src={worker.avatarUrl}
        alt={worker.name}
        className="h-9 w-9 rounded-full object-cover ring-2 ring-white"
      />
    );
  }

  const initials = worker.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <span
      aria-label={worker.name}
      className="flex h-9 w-9 items-center justify-center rounded-full bg-purple-100 text-sm font-semibold text-purple-700 ring-2 ring-white select-none"
    >
      {initials}
    </span>
  );
}

function StarRating({ rating }: { rating: number }) {
  const clamped = Math.min(5, Math.max(0, rating));
  const full = Math.floor(clamped);
  const hasHalf = clamped - full >= 0.5;

  return (
    <span className="flex items-center gap-0.5" aria-label={`${clamped} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => {
        const filled = i < full || (i === full && hasHalf);
        return (
          <Star
            key={i}
            size={13}
            className={cn(
              "transition-colors",
              filled
                ? "fill-amber-400 text-amber-400"
                : "fill-gray-200 text-gray-200"
            )}
          />
        );
      })}
    </span>
  );
}

export function ServiceCard({
  id,
  title,
  description,
  price,
  pricingType,
  skills,
  worker,
  availability,
  isAvailableNow = false,
  onRequest,
  className,
}: ServiceCardProps) {
  const truncatedDescription =
    description.length > MAX_DESCRIPTION_CHARS
      ? description.slice(0, MAX_DESCRIPTION_CHARS).trimEnd() + "..."
      : description;

  const visibleSkills = skills.slice(0, MAX_VISIBLE_SKILLS);
  const hiddenCount = Math.max(0, skills.length - MAX_VISIBLE_SKILLS);

  const formattedPrice = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price);

  return (
    <article
      className={cn(
        "group flex flex-col rounded-2xl border border-gray-200 bg-white shadow-sm",
        "transition-all duration-200 hover:shadow-md hover:-translate-y-0.5",
        className
      )}
    >
      {/* Card body */}
      <div className="flex flex-1 flex-col gap-4 p-5">
        {/* Title */}
        <h3 className="line-clamp-2 text-base font-semibold leading-snug text-gray-900 group-hover:text-purple-700 transition-colors">
          {title}
        </h3>

        {/* Description */}
        <p className="text-sm leading-relaxed text-gray-500">
          {truncatedDescription}
        </p>

        {/* Skills */}
        {visibleSkills.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Required skills">
            {visibleSkills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700 ring-1 ring-inset ring-purple-200"
              >
                {skill}
              </span>
            ))}
            {hiddenCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-500">
                +{hiddenCount} more
              </span>
            )}
          </div>
        )}

        {/* Divider */}
        <hr className="border-gray-100" />

        {/* Worker info */}
        <div className="flex items-center gap-3">
          <Avatar worker={worker} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-gray-800">
              {worker.name}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              <StarRating rating={worker.rating} />
              <span className="text-xs text-gray-400">
                {worker.rating.toFixed(1)}{" "}
                <span className="text-gray-300">({worker.reviewCount})</span>
              </span>
            </div>
          </div>
        </div>

        {/* Availability */}
        <div
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium",
            isAvailableNow
              ? "bg-emerald-50 text-emerald-700"
              : "bg-gray-50 text-gray-500"
          )}
          aria-label="Availability"
        >
          {isAvailableNow ? (
            <CheckCircle size={13} className="shrink-0" aria-hidden="true" />
          ) : (
            <Calendar size={13} className="shrink-0 text-gray-400" aria-hidden="true" />
          )}
          <span className="truncate">{availability}</span>
        </div>
      </div>

      {/* Card footer */}
      <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-5 py-4">
        {/* Price */}
        <div className="flex items-baseline gap-1">
          <DollarSign
            size={14}
            className="self-center text-gray-400"
            aria-hidden="true"
          />
          <span className="text-xl font-bold text-gray-900">
            {formattedPrice.replace(/^\$/, "")}
          </span>
          <span className="flex items-center gap-0.5 text-xs text-gray-400">
            {pricingType === "hourly" ? (
              <>
                <Clock size={11} aria-hidden="true" />
                /hr
              </>
            ) : (
              "fixed"
            )}
          </span>
        </div>

        {/* CTA */}
        <button
          type="button"
          onClick={() => onRequest?.(id)}
          className={cn(
            "inline-flex items-center rounded-lg px-4 py-2 text-sm font-semibold",
            "bg-purple-600 text-white shadow-sm",
            "transition-all duration-150",
            "hover:bg-purple-700 hover:shadow-md active:scale-95",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2",
            "disabled:cursor-not-allowed disabled:opacity-50"
          )}
        >
          Request Service
        </button>
      </div>
    </article>
  );
}

export default ServiceCard;
