import os
from fastapi import FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from app.models.schemas import (
    HealthResponse,
    IntentRequest,
    IntentResponse,
    RankRequest,
    RankResponse,
    EmbedRequest,
    EmbedResponse,
    ModerateRequest,
    ModerateResponse,
    Intent
)
from app.search.nlp import (
    extract_intent_nlp,
    rank_and_explain_candidates,
    generate_text_embedding,
    moderate_text
)

app = FastAPI(
    title="StudentHub AI Service",
    description="Natural Language Intent Extraction, Semantic Search, and Intelligent Ranking for StudentHub",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN", "local-dev-shared-secret")

def verify_token(x_service_token: str = Header(None)):
    if SERVICE_TOKEN and x_service_token and x_service_token != SERVICE_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid service authorization token"
        )

@app.get("/api/health", response_model=HealthResponse)
def health_check():
    return HealthResponse()

@app.post("/api/intent", response_model=IntentResponse)
def extract_intent_endpoint(payload: IntentRequest):
    intent_data = extract_intent_nlp(payload.query, payload.context)
    return IntentResponse(intent=Intent(**intent_data))

@app.post("/api/search/rank", response_model=RankResponse)
def rank_candidates_endpoint(payload: RankRequest):
    ranked = rank_and_explain_candidates(
        query=payload.query,
        intent=payload.intent or {},
        candidates=payload.candidates,
        weights=payload.weights,
        explain=payload.explain if payload.explain is not None else True
    )
    if payload.limit:
        ranked = ranked[:payload.limit]
    return RankResponse(results=ranked)

@app.post("/api/embed", response_model=EmbedResponse)
def embed_endpoint(payload: EmbedRequest):
    vectors = [generate_text_embedding(t) for t in payload.texts]
    return EmbedResponse(vectors=vectors, dim=64, model="studenthub-fast-semantic-v1")

@app.post("/api/moderate", response_model=ModerateResponse)
def moderate_endpoint(payload: ModerateRequest):
    allowed, flag, reason = moderate_text(payload.title, payload.description or "")
    return ModerateResponse(allowed=allowed, flag=flag, reason=reason)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
