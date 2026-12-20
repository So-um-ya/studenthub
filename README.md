# StudentHub

**AI-Powered Multi-College Student Service Marketplace**

A production-grade web application where verified students can offer services to other students and find real student workers for their needs. The defining feature is an AI-powered search and matching system that understands natural-language requests, searches real registered workers, and recommends the most suitable matches.

---

## Quick Start

### Prerequisites
- **Node.js** ≥ 18.0.0
- **Python** ≥ 3.9
- **MongoDB** (local or atlas)

### Setup (3 terminals)

**Terminal 1 - Backend API**
```bash
cd studenthub/backend
npm run dev
# Runs on http://localhost:5000
```

**Terminal 2 - AI Service**
```bash
cd studenthub/ai-service
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
# Runs on http://localhost:8000
```

**Terminal 3 - Frontend**
```bash
cd studenthub/frontend
npm run dev
# Runs on http://localhost:5173
```

### Seed Demo Data

```bash
cd studenthub/backend
npm run seed
# Demo users (password: password123):
#   • rahul@abc.edu   (Java Expert, ₹300/hr)
#   • ananya@xyz.edu  (Video Editor, ₹1500 flat)
#   • vikram@xyz.edu  (Python Tutor, ₹150/hr)
```

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   React Frontend                        │
│             (TypeScript, Tailwind CSS)                  │
└────────────────────┬────────────────────────────────────┘
                     │ HTTP / WebSockets
                     ↓
┌─────────────────────────────────────────────────────────┐
│              Node.js / Express Backend                  │
│  (REST APIs, Real-time Messaging, Search Orchestration)│
└────────────────────┬────────────────────────────────────┘
                     │ HTTP
                     ↓
┌─────────────────────────────────────────────────────────┐
│         Python FastAPI AI Service                       │
│  (Intent Extraction, Semantic Ranking, Moderation)     │
└─────────────────────────────────────────────────────────┘
                     │
                     ↓
            ┌────────────────┐
            │   MongoDB      │
            │  (Data Store)  │
            └────────────────┘
```

---

## Project Structure

```
studenthub/
│
├── backend/                          # Node.js / Express API
│   ├── src/
│   │   ├── controllers/              # Request handlers
│   │   ├── services/                 # Business logic
│   │   │   ├── authService.js
│   │   │   ├── profileService.js
│   │   │   ├── searchService.js      # AI search orchestration
│   │   │   ├── aiClient.js           # AI service bridge
│   │   │   └── payments/             # Payment abstractions
│   │   ├── models/                   # Mongoose schemas
│   │   ├── routes/                   # API endpoints
│   │   ├── middleware/               # Auth, validation, CORS
│   │   ├── validators/               # Input validation (Zod)
│   │   ├── config/                   # Environment & constants
│   │   ├── sockets/                  # Real-time messaging
│   │   ├── seed/                     # Demo data seeding
│   │   └── utils/                    # Helpers (serializers, errors)
│   ├── package.json
│   └── .env.example
│
├── frontend/                         # React + TypeScript
│   ├── src/
│   │   ├── components/               # UI components
│   │   ├── pages/                    # Route pages
│   │   ├── hooks/                    # Custom hooks
│   │   ├── services/                 # API clients
│   │   ├── context/                  # State management
│   │   └── styles/                   # Tailwind config
│   ├── package.json
│   └── vite.config.ts
│
├── ai-service/                       # Python FastAPI
│   ├── app/
│   │   ├── main.py                   # FastAPI app
│   │   ├── models/schemas.py         # Pydantic schemas
│   │   └── search/nlp.py             # NLP + ranking logic
│   ├── tests/                        # Pytest suite
│   ├── requirements.txt
│   └── .venv/                        # Python virtual environment
│
├── package.json                      # Monorepo scripts
├── setup.sh                          # Setup automation
└── README.md                         # This file
```

---

## Environment Variables

### Backend (.env)

```env
# Server
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Database
MONGODB_URI=mongodb://127.0.0.1:27017/studenthub
MONGODB_URI_TEST=mongodb://127.0.0.1:27017/studenthub_test

# JWT
JWT_SECRET=your_jwt_secret_here
JWT_REFRESH_SECRET=your_refresh_secret_here
JWT_ACCESS_EXPIRES=15m
JWT_REFRESH_EXPIRES=30d

# AI Service
AI_BASE_URL=http://127.0.0.1:8000
AI_SERVICE_TOKEN=local-dev-shared-secret
AI_TIMEOUT_MS=20000

# Payments
PAYMENT_PROVIDER=mock
PLATFORM_FEE_PERCENT=5

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=300
AUTH_RATE_LIMIT_MAX=20
SEARCH_RATE_LIMIT_MAX=60
```

### Frontend (.env)

```env
VITE_API_URL=http://localhost:5000
VITE_WS_URL=ws://localhost:5000
```

---

## Core Features

### 1. **AI-Powered Search**
- Natural language understanding
- Intent extraction (skills, budget, availability, urgency)
- Semantic ranking with explainability
- Fallback to lexical search if AI unavailable
- Anti-hallucination guarantee: AI can only rank real workers

### 2. **Dual Marketplace Modes**

**Service Marketplace**: Workers publish services
```
Title: Java Project Debugging & Tutoring
Price: ₹300/hour
Skills: Java, Spring Boot
Availability: Evenings
```

**Job Marketplace**: Customers post requirements
```
Title: Need a photographer
Budget: ₹1,500
Date: Saturday
Duration: 4 hours
```

### 3. **Student Verification**
- College email verification
- Department & year tracking
- Verified badge on profiles
- Future: Student ID verification

### 4. **Real-Time Messaging**
- Socket.IO-based 1:1 chat
- Online/offline status
- Typing indicators
- Unread counts
- Message notifications

### 5. **Payment System**
- **Mock Provider** (v1): Simulated escrow flow
- **Future**: Razorpay, Stripe, UPI integration
- Escrow-held funds release on completion
- Platform fee deduction (configurable)

### 6. **Reviews & Reputation**
- 5-star ratings
- Textual feedback
- Completion rate tracking
- Response rate metrics
- Verified badge system

### 7. **Admin Dashboard**
- Student/college management
- Content moderation
- Report/dispute resolution
- Platform analytics
- Weight configuration for search ranking

---

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new student
- `POST /api/auth/login` - Login with email/password
- `POST /api/auth/refresh` - Refresh access token
- `POST /api/auth/logout` - Logout (invalidate tokens)

### Search
- `POST /api/search/ai` - Natural language search for workers
- `GET /api/search/recent` - Recent searches (for autocomplete)
- `POST /api/search/track-click` - Analytics on clicked results

### Profiles
- `GET /api/profiles/:id` - Public profile with reviews
- `PUT /api/profiles/me` - Update own profile
- `GET /api/profiles/me/services` - My published services

### Services
- `POST /api/services` - Create new service
- `GET /api/services/:id` - Service details
- `PUT /api/services/:id` - Update service
- `DELETE /api/services/:id` - Archive service

### Service Requests
- `POST /api/requests` - Request a service
- `GET /api/requests/:id` - Request details
- `PUT /api/requests/:id` - Update request (accept, reject, complete)

### Messaging
- `GET /api/messages/:conversationId` - Load chat history
- `POST /api/messages` - Send message (WebSocket backup)
- `GET /api/conversations` - List my active chats

### Payments
- `POST /api/payments/initiate` - Start payment for request
- `POST /api/payments/confirm` - Mark payment received
- `GET /api/payments/:id` - Payment status

### Admin
- `GET /api/admin/dashboard` - Platform stats
- `GET /api/admin/reports` - Moderation queue
- `PUT /api/admin/reports/:id` - Resolve report

---

## AI Search Pipeline

```
1. Query Input
   "Find someone who can fix my Java project tonight"
        ↓
2. Intent Extraction (AI Service)
   skills: ["java"]
   urgency: "HIGH"
   slots: ["EVENING"]
        ↓
3. MongoDB Candidate Query
   Filter by skills, availability, college
   Return top 50 candidates
        ↓
4. Ranking (AI Service)
   Score each candidate on:
   - Skill match (40%)
   - Rating (20%)
   - Completed jobs (15%)
   - Price match (15%)
   - Availability (10%)
        ↓
5. Explainability
   "Why Rahul?
   ✓ Strong Java skill match
   ✓ Available tonight
   ✓ 4.8★ rating"
        ↓
6. Results to Frontend
```

---

## Data Models

### User
```javascript
{
  _id: ObjectId,
  name: String,
  email: String (unique),
  passwordHash: String,
  college: ObjectId (ref College),
  isVerified: Boolean,
  refreshTokens: [String],
  createdAt: Date,
  updatedAt: Date
}
```

### StudentProfile
```javascript
{
  _id: ObjectId,
  user: ObjectId (ref User),
  bio: String,
  department: String,
  year: Number (1-4),
  skills: [String],
  skillSlugs: [String],
  rating: Number (0-5),
  completedJobs: Number,
  responseRate: Number (0-1),
  completionRate: Number (0-1),
  availability: {
    days: [String],       // MON, TUE, ...
    slots: [String]       // MORNING, AFTERNOON, EVENING
  }
}
```

### Service
```javascript
{
  _id: ObjectId,
  owner: ObjectId (ref User),
  title: String,
  description: String,
  categorySlug: String,
  skillSlugs: [String],
  pricingType: String,  // FIXED, HOURLY, NEGOTIABLE
  price: Number,
  status: String,       // ACTIVE, PAUSED, ARCHIVED
  createdAt: Date
}
```

### ServiceRequest
```javascript
{
  _id: ObjectId,
  customer: ObjectId (ref User),
  worker: ObjectId (ref User),
  service: ObjectId (ref Service),
  status: String,  // PENDING, ACCEPTED, IN_PROGRESS, COMPLETED, CANCELLED
  agreedPrice: Number,
  preferredDate: Date,
  preferredTime: String,
  message: String,
  createdAt: Date,
  completedAt: Date
}
```

---

## Search Ranking Weights

Configurable in `backend/src/config/ranking.js`:

```javascript
RAW_WEIGHTS = {
  semanticSkillMatch: 0.35,
  serviceMatch: 0.20,
  availability: 0.15,
  rating: 0.10,
  completedJobs: 0.05,
  priceMatch: 0.05,
  responseRate: 0.05,
  completionRate: 0.05
}
```

Admin can tweak these weights via dashboard to tune search results.

---

## Testing

### Backend Tests
```bash
cd studenthub/backend
npm test
```

### AI Service Tests
```bash
cd studenthub/ai-service
PYTHONPATH=. .venv/bin/pytest tests/
```

---

## Key Design Decisions

### 1. Anti-Hallucination Guarantee (Spec §7)
The AI service **never queries MongoDB directly**. It receives a fixed candidate list from the backend and may only rank IDs from that list. Results are validated on return — any unknown worker IDs are discarded and logged.

### 2. Payment Abstraction
`PaymentService` defines the interface; `MockPaymentService` implements it locally. Adding Razorpay/Stripe requires only a new provider subclass — marketplace logic never changes.

### 3. Modular Services
All business logic lives in `services/`. Controllers are thin wrappers that parse requests and call services. This makes logic reusable across HTTP, WebSockets, and future APIs (mobile, CLI, etc.).

### 4. CORS Allow-List
CORS is configured with an explicit allow-list (not `*`), since auth cookies ride along on requests. Managed via `CORS_ORIGINS` env var.

### 5. Rate Limiting Per Route
Different endpoints have different limits:
- General: 300 req/15min
- Auth (login, register): 20 req/15min
- Search: 60 req/15min

---

## Deployment

### Docker Compose (Recommended)
```bash
docker-compose up
# Brings up backend, ai-service, mongo, frontend
```

### Manual
1. Set up MongoDB instance
2. Configure `.env` files
3. Run each service in separate terminal (see Quick Start)

### Environment
- **Development**: Mock payments, local embeddings
- **Staging**: Real payment gateway, full AI service
- **Production**: Full monitoring, secure secrets, CDN

---

## Future Enhancements

### Phase 1 (Current)
- ✅ Backend architecture
- ✅ AI search engine (heuristic-based)
- ✅ Mock payments
- ✅ Seed data

### Phase 2
- React frontend UI
- Real-time messaging
- Reviews & ratings
- Admin dashboard

### Phase 3
- MongoDB Vector Search for embeddings
- Redis caching for intent extraction
- Background jobs (BullMQ) for embedding sync
- Email notifications

### Phase 4
- Mobile app (React Native)
- Real payment integration (Razorpay)
- Video call integration
- Advanced moderation
- ML-based reputation weighting

---

## Troubleshooting

### "AI service unreachable"
- Ensure Python venv is activated: `cd ai-service && .venv/bin/python -m uvicorn app.main:app --port 8000`
- Check http://localhost:8000/api/health

### "MongoDB connection refused"
- Ensure MongoDB is running: `mongod` or `brew services start mongodb-community`
- Or use MongoDB Atlas: set `MONGODB_URI` in `.env`

### Frontend build errors
- Clear node_modules: `rm -rf frontend/node_modules && npm install`
- Ensure Node 18+: `node -v`

### Seed data not found
- Run `npm run seed` from `studenthub/backend`
- Check .env `MONGODB_URI` points to correct database

---

## Contributing

1. Create a feature branch: `git checkout -b feature/my-feature`
2. Commit changes: `git commit -m "feat: add my feature"`
3. Push and create a PR
4. Ensure tests pass: `npm test` (backend), `pytest` (ai-service)

---

## License

MIT

---

## Credits

Built as a startup-grade marketplace platform for the StudentHub project.
