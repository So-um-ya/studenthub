import pytest
from app.search.nlp import (
    extract_intent_nlp,
    rank_and_explain_candidates,
    moderate_text
)

def test_intent_extraction_java():
    query = "Find someone who can fix my Java project tonight"
    intent = extract_intent_nlp(query)
    assert "java" in intent["skills"]
    assert intent["urgency"] == "HIGH"
    assert "EVENING" in intent["slots"]

def test_intent_extraction_photographer():
    query = "I need a photographer for our college fest this weekend"
    intent = extract_intent_nlp(query)
    assert "photography" in intent["skills"]
    assert "SAT" in intent["days"] or "SUN" in intent["days"]

def test_intent_extraction_budget():
    query = "I need a video editor under ₹500"
    intent = extract_intent_nlp(query)
    assert "video editing" in intent["skills"]
    assert intent["budget"]["max"] == 500.0

def test_anti_hallucination_and_ranking():
    candidates = [
        {
            "workerId": "worker-1-rahul",
            "name": "Rahul",
            "skills": ["java", "spring boot"],
            "rating": 4.8,
            "completedJobs": 18
        },
        {
            "workerId": "worker-2-ananya",
            "name": "Ananya",
            "skills": ["graphic design", "figma"],
            "rating": 4.9,
            "completedJobs": 12
        }
    ]
    query = "Find someone who can fix my Java project"
    intent = extract_intent_nlp(query)
    ranked = rank_and_explain_candidates(query, intent, candidates)

    # Must only contain IDs from candidates
    candidate_ids = {c["workerId"] for c in candidates}
    for r in ranked:
        assert r["workerId"] in candidate_ids

    # Rahul must be top ranked for Java
    assert ranked[0]["workerId"] == "worker-1-rahul"
    assert any("Java" in reason for reason in ranked[0]["reasons"])

def test_academic_misconduct_moderation():
    allowed, flag, reason = moderate_text("Take online exam for me tomorrow")
    assert allowed is False
    assert flag == "ACADEMIC_MISCONDUCT"

    allowed, flag, reason = moderate_text("Java Tutoring and Debugging assistance")
    assert allowed is True
