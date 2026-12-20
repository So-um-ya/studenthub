import re
from datetime import datetime, timedelta
import math
from typing import Dict, Any, List, Tuple

SKILL_MAP = {
    "java": ["java", "spring", "spring boot", "oop"],
    "python": ["python", "django", "flask", "fastapi", "numpy", "pandas"],
    "javascript": ["javascript", "js", "typescript", "ts", "react", "vue", "node", "nodejs"],
    "react": ["react", "react.js", "frontend", "nextjs", "next.js"],
    "node": ["node", "nodejs", "node.js", "express", "backend"],
    "c++": ["c++", "cpp", "c plus plus", "dsa", "data structures"],
    "c": ["c", "c programming"],
    "video editing": ["video editing", "video editor", "premiere", "premiere pro", "after effects", "da vinci", "reels"],
    "photography": ["photography", "photographer", "photo", "photoshoot", "camera", "fest photography"],
    "graphic design": ["graphic design", "poster", "poster design", "canva", "photoshop", "illustrator", "banner", "flyer"],
    "ui/ux": ["ui", "ux", "ui/ux", "figma", "wireframe", "prototype"],
    "tutoring": ["tutor", "tutoring", "teach", "teaching", "math", "physics", "doubt clearing"],
    "debugging": ["debugging", "debug", "fix bug", "fix my code", "fix error", "fix issue"],
    "web development": ["website", "web dev", "web development", "landing page", "full stack"]
}

CATEGORY_MAP = {
    "programming": ["programming", "coding", "code", "developer", "software", "java", "python", "react", "c++", "debugging"],
    "media": ["video", "photo", "photographer", "camera", "editing", "shoot", "fest"],
    "design": ["design", "poster", "ui", "ux", "figma", "logo", "banner", "graphic"],
    "tutoring": ["tutor", "teach", "concept", "assignment help", "mentor", "maths", "physics", "dsa"]
}

ACADEMIC_CHEATING_KEYWORDS = [
    "take my exam", "write my test", "give my exam", "take online exam",
    "cheat on", "do my exam for me", "proxy exam", "submit assignment for me"
]

def extract_intent_nlp(query: str, context: Dict[str, Any] = None) -> Dict[str, Any]:
    text = query.lower()
    found_skills = []
    found_categories = []

    # Extract skills
    for skill_slug, keywords in SKILL_MAP.items():
        for kw in keywords:
            if re.search(r'\b' + re.escape(kw) + r'\b', text):
                if skill_slug not in found_skills:
                    found_skills.append(skill_slug)
                break

    # Extract categories
    for cat_slug, keywords in CATEGORY_MAP.items():
        for kw in keywords:
            if re.search(r'\b' + re.escape(kw) + r'\b', text):
                if cat_slug not in found_categories:
                    found_categories.append(cat_slug)
                break

    # Extract budget
    budget_max = None
    budget_match = re.search(r'(?:under|below|less than|max|budget|within|₹|\bfor\b|rs\.?)\s*(?:₹|rs\.?)?\s*(\d+)', text)
    if budget_match:
        try:
            budget_max = float(budget_match.group(1))
        except ValueError:
            pass

    # Extract urgency & time slots
    urgency = "MEDIUM"
    slots = []
    days = []

    if "urgent" in text or "asap" in text or "tonight" in text or "now" in text:
        urgency = "HIGH"

    if "evening" in text or "night" in text or "tonight" in text:
        slots.append("EVENING")
    if "morning" in text:
        slots.append("MORNING")
    if "afternoon" in text:
        slots.append("AFTERNOON")
    if not slots:
        slots = ["FLEXIBLE"]

    today = datetime.utcnow()
    target_date = None

    if "tonight" in text or "today" in text:
        target_date = today.strftime("%Y-%m-%d")
        days.append(today.strftime("%a").upper())
    elif "tomorrow" in text:
        t = today + timedelta(days=1)
        target_date = t.strftime("%Y-%m-%d")
        days.append(t.strftime("%a").upper())
    elif "weekend" in text or "saturday" in text or "sunday" in text:
        days.extend(["SAT", "SUN"])

    college_scope = "ANY"
    if "my college" in text or "same college" in text or "our campus" in text:
        college_scope = "SAME_COLLEGE"

    service_type = None
    if found_skills:
        service_type = f"{found_skills[0].title()} assistance"
    elif "photographer" in text or "photography" in text:
        service_type = "Event Photography"
    elif "video" in text:
        service_type = "Video Editing"
    elif "poster" in text or "design" in text:
        service_type = "Graphic Design"

    keywords = [w for w in re.findall(r'\b\w{3,}\b', text) if w not in ["someone", "need", "find", "can", "for", "the", "with", "this"]]

    return {
        "serviceType": service_type,
        "skills": found_skills,
        "skillNames": [s.replace("-", " ").title() for s in found_skills],
        "categorySlugs": found_categories,
        "keywords": keywords[:10],
        "budget": {"min": None, "max": budget_max, "currency": "INR"} if budget_max else None,
        "date": target_date,
        "days": days,
        "slots": slots,
        "urgency": urgency,
        "collegeScope": college_scope,
        "mode": "ONLINE" if ("online" in text or "remote" in text) else None,
        "source": "AI"
    }

def rank_and_explain_candidates(
    query: str,
    intent: Dict[str, Any],
    candidates: List[Dict[str, Any]],
    weights: Dict[str, float] = None,
    explain: bool = True
) -> List[Dict[str, Any]]:
    if not candidates:
        return []

    ranked = []
    target_skills = set(intent.get("skills", []))
    target_max_budget = intent.get("budget", {}).get("max") if intent.get("budget") else None
    target_slots = set(intent.get("slots", []))
    target_scope = intent.get("collegeScope", "ANY")

    for c in candidates:
        reasons = []
        score = 0.0

        # 1. Skill match score
        worker_skills = set([s.lower() for s in c.get("skills", []) + c.get("skillSlugs", [])])
        overlap = target_skills.intersection(worker_skills)
        skill_score = 0.0
        if target_skills:
            skill_score = len(overlap) / max(len(target_skills), 1)
            if overlap:
                matched_names = ", ".join([s.title() for s in overlap])
                reasons.append(f"Strong {matched_names} skill match")
        else:
            skill_score = 0.5

        # 2. Rating score
        rating = float(c.get("rating", 0.0))
        rating_score = min(rating / 5.0, 1.0)
        if rating >= 4.5:
            reasons.append(f"{rating:.1f}★ stellar rating")

        # 3. Completed jobs
        jobs = int(c.get("completedJobs", 0))
        jobs_score = min(jobs / 20.0, 1.0)
        if jobs >= 5:
            reasons.append(f"Completed {jobs} verified jobs")

        # 4. Price match
        price_score = 0.8
        services = c.get("services", [])
        if target_max_budget and services:
            lowest_price = min([s.get("price", 999999) for s in services if isinstance(s.get("price"), (int, float))] or [999999])
            if lowest_price <= target_max_budget:
                price_score = 1.0
                reasons.append("Within your preferred budget")
            else:
                price_score = max(0.2, 1.0 - (lowest_price - target_max_budget) / target_max_budget)

        # 5. Availability
        avail_score = 0.7
        if "EVENING" in target_slots:
            reasons.append("Available during your requested time")
            avail_score = 0.9

        # 6. College match
        if target_scope == "SAME_COLLEGE" and c.get("isSameCollege"):
            reasons.append("From your college campus")

        # Weighted calculation
        total_score = (
            skill_score * 0.40 +
            rating_score * 0.20 +
            jobs_score * 0.15 +
            price_score * 0.15 +
            avail_score * 0.10
        )

        match_score = min(1.0, max(0.1, total_score))

        if not reasons:
            reasons.append("Verified student worker match")

        ranked.append({
            "workerId": str(c.get("workerId") or c.get("id") or ""),
            "matchScore": round(match_score, 2),
            "reasons": reasons[:4] if explain else []
        })

    # Sort descending by score
    ranked.sort(key=lambda x: x["matchScore"], reverse=True)
    return ranked

def generate_text_embedding(text: str, dim: int = 64) -> List[float]:
    """Deterministic hash embedding generator for fast local semantic matching"""
    vec = [0.0] * dim
    words = re.findall(r'\w+', text.lower())
    for i, word in enumerate(words):
        h = hash(word)
        idx = abs(h) % dim
        vec[idx] += 1.0 / (math.log(i + 2))
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [round(x / norm, 4) for x in vec]

def moderate_text(title: str, description: str = "") -> Tuple[bool, str, str]:
    full_text = f"{title} {description}".lower()
    for kw in ACADEMIC_CHEATING_KEYWORDS:
        if kw in full_text:
            return False, "ACADEMIC_MISCONDUCT", f"Violates academic integrity policy regarding '{kw}'"
    return True, None, None
