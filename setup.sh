#!/bin/bash
set -e

cd "$(dirname "$0")"

echo "=== StudentHub Full Stack Setup & Demo ==="
echo ""

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${BLUE}1. Checking environment...${NC}"
node -v
python3 --version

echo -e "${BLUE}2. Installing backend dependencies...${NC}"
cd backend
npm install --omit=optional
cd ..

echo -e "${BLUE}3. Setting up Python AI Service...${NC}"
cd ai-service
python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
cd ..

echo -e "${BLUE}4. Installing frontend dependencies...${NC}"
cd frontend
npm install
cd ..

echo -e "${YELLOW}Note: Start the demo with:${NC}"
echo ""
echo -e "${GREEN}# Terminal 1 - Backend API${NC}"
echo "cd studenthub/backend && npm run dev"
echo ""
echo -e "${GREEN}# Terminal 2 - AI Service${NC}"
echo "cd studenthub/ai-service && .venv/bin/python -m uvicorn app.main:app --reload --port 8000"
echo ""
echo -e "${GREEN}# Terminal 3 - Frontend${NC}"
echo "cd studenthub/frontend && npm run dev"
echo ""
echo -e "${YELLOW}Then seed the database:${NC}"
echo "cd studenthub/backend && npm run seed"
echo ""
echo -e "${GREEN}Demo Users (password: password123):${NC}"
echo "  • rahul@abc.edu   (Java Expert, ₹300/hr)"
echo "  • ananya@xyz.edu  (Video Editor, ₹1500 flat)"
echo "  • vikram@xyz.edu  (Python Tutor, ₹150/hr)"
echo ""
