from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any

class HealthResponse(BaseModel):
    status: str = "ok"
    version: str = "1.0.0"
    mode: str = "heuristic-semantic-engine"

class Budget(BaseModel):
    min: Optional[float] = None
    max: Optional[float] = None
    currency: Optional[str] = "INR"

class Intent(BaseModel):
    serviceType: Optional[str] = None
    skills: List[str] = []
    skillNames: List[str] = []
    categorySlugs: List[str] = []
    keywords: List[str] = []
    budget: Optional[Budget] = None
    date: Optional[str] = None
    days: List[str] = []
    slots: List[str] = []
    urgency: Optional[str] = "MEDIUM"
    collegeScope: Optional[str] = "ANY"
    mode: Optional[str] = None
    location: Optional[Dict[str, Any]] = None
    source: str = "AI"

class IntentRequest(BaseModel):
    query: str
    context: Optional[Dict[str, Any]] = None

class IntentResponse(BaseModel):
    intent: Intent

class Candidate(BaseModel):
    workerId: str
    name: Optional[str] = ""
    collegeId: Optional[str] = None
    collegeName: Optional[str] = ""
    city: Optional[str] = ""
    skills: List[str] = []
    skillSlugs: List[str] = []
    bio: Optional[str] = ""
    rating: float = 0.0
    completedJobs: int = 0
    responseRate: float = 0.0
    completionRate: float = 0.0
    services: List[Dict[str, Any]] = []
    availability: Optional[Dict[str, Any]] = None

class RankRequest(BaseModel):
    query: str
    intent: Optional[Dict[str, Any]] = None
    candidates: List[Dict[str, Any]] = []
    weights: Optional[Dict[str, float]] = None
    limit: Optional[int] = 10
    explain: Optional[bool] = True

class RankedResult(BaseModel):
    workerId: str
    matchScore: float
    reasons: List[str] = []

class RankResponse(BaseModel):
    results: List[RankedResult]

class EmbedRequest(BaseModel):
    texts: List[str]

class EmbedResponse(BaseModel):
    vectors: List[List[float]]
    model: str = "fast-hash-embedding"
    dim: int = 64

class ModerateRequest(BaseModel):
    title: str
    description: Optional[str] = ""
    kind: Optional[str] = "service"

class ModerateResponse(BaseModel):
    allowed: bool = True
    flag: Optional[str] = None
    reason: Optional[str] = None
