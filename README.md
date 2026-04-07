# AI Interview & Resume Generator

Full-stack web app that helps users generate interview strategy reports and tailored resume PDFs from a target job description and candidate profile.

The project uses:
- `frontend`: React + Vite client
- `backend`: Node.js + Express API
- `database`: MongoDB (via Mongoose)
- `AI`: Google Gemini (`@google/genai`)
- `PDF`: Puppeteer

---

## Features

- User authentication with JWT (stored in HTTP-only cookies)
- Protected frontend routes
- Upload resume file + self description + job description
- AI-generated interview report:
  - `title`
  - `matchScore`
  - `technicalQuestions`
  - `behavioralQuestions`
  - `skillGaps`
  - `preparationPlan`
- Fetch a single report by ID
- Fetch report history (list view)
- Generate downloadable resume PDF from a saved report

---

## Tech Stack

### Frontend (`frontend`)
- React 19
- React Router 7
- Axios
- Sass
- Vite

### Backend (`backend`)
- Express 5
- Mongoose
- JWT + bcrypt
- Multer (file upload)
- `@google/genai` + Zod
- Puppeteer

---

## Project Structure

```text
fullstackProj/
  backend/
    server.js
    src/
      app.js
      config/
      controllers/
      middlewares/
      models/
      routes/
      services/
  frontend/
    src/
      app.routes.jsx
      features/
        auth/
        interview/
```

---

## Environment Variables

Create `backend/.env`:

```env
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
GEMINI_API_KEY=your_gemini_api_key

# Optional: use local browser for Puppeteer on Windows
# PUPPETEER_EXECUTABLE_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe

# Optional: enable stricter Gemini schema-constrained decoding
# GEMINI_INTERVIEW_USE_RESPONSE_SCHEMA=1
```

---

## Setup & Run

### 1) Install dependencies

```bash
cd backend
npm install

cd ../frontend
npm install
```

### 2) Run backend

```bash
cd backend
npm run dev
```

Backend runs on `http://localhost:3000`.

### 3) Run frontend

```bash
cd frontend
npm run dev
```

Frontend runs on `http://localhost:5173`.

---

## API Overview

Base URL: `http://localhost:3000/api`

### Auth
- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/logout`
- `GET /auth/get-me` (protected)

### Interview
- `POST /interview/` (protected, multipart form-data with `resume`)
- `GET /interview/report/:interviewId` (protected)
- `GET /interview/` (protected)
- `POST /interview/resume/pdf/:interviewReportId` (protected)

---

## Data Model (Interview Report)

Saved interview report includes:

- `title: String` (required)
- `jobDescription: String` (required)
- `resume: String`
- `selfDescription: String`
- `matchScore: Number (0-100)`
- `technicalQuestions: [{ question, intention, answer }]`
- `behavioralQuestions: [{ question, intention, answer }]`
- `skillGaps: [{ skill, severity }]`
- `preparationPlan: [{ day, focus, tasks[] }]`
- `user: ObjectId`

---

## Common Issues & Fixes

### 1) Frontend request goes to `localhost:5173` and returns 404
Use `axios.create({ baseURL: "http://localhost:3000" })` (not `origin`).

### 2) Report not loading on refresh by ID
Backend query must use `_id`, not `id`:
- Correct: `findOne({ _id: interviewId, user: req.user.id })`

### 3) `Cast to ObjectId failed for value "[object Object]"`
Make sure route params are passed as strings, not objects:
- `const { interviewId } = useParams()`
- call API with `generateResumePDF(interviewId)`

### 4) Puppeteer `spawn EFTYPE` on Windows
Use installed Chrome/Edge by setting:
- `PUPPETEER_EXECUTABLE_PATH`
or install browser binary:
- `npx puppeteer browsers install chrome`

---

## Security Notes

- Auth uses cookie token + blacklist check in middleware.
- CORS is configured to allow `http://localhost:5173` with credentials.
- Protected interview routes require valid token.

---

## Future Improvements

- Add TypeScript across frontend/backend
- Add test coverage (unit + integration)
- Add request validation middleware for all routes
- Add centralized error handler
- Add deployment configs (Docker compose, CI pipeline)

