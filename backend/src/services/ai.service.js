const { GoogleGenAI } = require("@google/genai");
const { z } = require("zod");
const { zodToJsonSchema } = require("zod-to-json-schema");
const puppeteer = require("puppeteer");

// The client gets the API key from the environment variable `GEMINI_API_KEY`.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const interviewReportSchema = z.object({
  matchScore: z
    .number()
    .min(0)
    .max(100)
    .describe(
      "Match score between candidate profile and job description, 0 to 100.",
    ),
  technicalQuestions: z.array(
    z.object({
      question: z.string(),
      intention: z.string(),
      answer: z.string(),
    }),
  ),
  behavioralQuestions: z.array(
    z.object({
      question: z.string(),
      intention: z.string(),
      answer: z.string(),
    }),
  ),
  skillGaps: z.array(
    z.object({
      skill: z.string(),
      severity: z.enum(["low", "medium", "high"]),
    }),
  ),
  preparationPlan: z.array(
    z.object({
      day: z.number(),
      focus: z.string(),
      tasks: z.array(z.string()),
    }),
  ),
  title: z.string(),
});

/** "Technical Questions", technical_questions, technicalQuestions → same id */
function normalizeKeyName(key) {
  return String(key)
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

/**
 * Find a value by flexible key name on `obj`, then on any nested plain object
 * one level deep (Gemini sometimes nests under `report`, `data`, etc.).
 */
function pickLoose(obj, ...canonicalKeyForms) {
  if (!obj || typeof obj !== "object") return undefined;
  const wanted = new Set(canonicalKeyForms.map((k) => normalizeKeyName(k)));
  for (const k of Object.keys(obj)) {
    if (wanted.has(normalizeKeyName(k))) return obj[k];
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const k of Object.keys(v)) {
        if (wanted.has(normalizeKeyName(k))) return v[k];
      }
    }
  }
  return undefined;
}

/** Strip outer backticks / stray quotes and parse JSON-in-a-string. */
function coerceJsonObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  if (typeof value !== "string") return null;
  let s = value
    .trim()
    .replace(/^[`'"]+|[`'"]+$/g, "")
    .trim();
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function normalizeQuestionList(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    const o = coerceJsonObject(item);
    if (!o || typeof o !== "object") continue;
    out.push({
      question: String(o.question ?? ""),
      intention: String(o.intention ?? ""),
      answer: String(o.answer ?? o.how_to_answer ?? ""),
    });
  }
  return out;
}

function normalizeSkillGaps(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    const o = coerceJsonObject(item);
    if (!o || typeof o !== "object") continue;
    const sev = String(o.severity ?? "medium").toLowerCase();
    const severity =
      sev === "low" || sev === "medium" || sev === "high" ? sev : "medium";
    out.push({
      skill: String(o.skill ?? ""),
      severity,
    });
  }
  return out;
}

function normalizePreparationPlan(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    const o = coerceJsonObject(item);
    if (!o || typeof o !== "object") continue;
    let day = Number(o.day ?? o.day_number);
    const focus = String(o.focus ?? o.focus_area ?? "");
    let tasks = o.tasks;
    if (!Array.isArray(tasks)) tasks = [];
    tasks = tasks.map((t) => String(t));
    if (!Number.isFinite(day)) {
      day = out.length + 1;
    }
    out.push({ day, focus, tasks });
  }
  return out;
}

/**
 * Gemini sometimes returns Title Case / snake_case keys and stringified
 * array elements. Map everything to the Zod schema shape.
 */
function normalizeRawInterviewReport(parsed) {
  const matchRaw = pickLoose(
    parsed,
    "matchScore",
    "match_score",
    "Match Score",
  );
  const matchScore =
    typeof matchRaw === "number"
      ? matchRaw
      : Number.parseInt(String(matchRaw ?? "0"), 10);

  const technicalQuestions = normalizeQuestionList(
    pickLoose(
      parsed,
      "technicalQuestions",
      "technical_questions",
      "Technical Questions",
    ),
  );
  const behavioralQuestions = normalizeQuestionList(
    pickLoose(
      parsed,
      "behavioralQuestions",
      "behavioral_questions",
      "Behavioral Questions",
    ),
  );
  const skillGaps = normalizeSkillGaps(
    pickLoose(parsed, "skillGaps", "skill_gaps", "Skill Gaps"),
  );
  const preparationPlan = normalizePreparationPlan(
    pickLoose(
      parsed,
      "preparationPlan",
      "preparation_plan",
      "Preparation Plan",
    ),
  );

  const title = String(pickLoose(parsed, "title", "Title"));

  return interviewReportSchema.parse({
    matchScore: Number.isFinite(matchScore) ? matchScore : 0,
    technicalQuestions,
    behavioralQuestions,
    skillGaps,
    preparationPlan,
    title,
  });
}

async function generateInterviewReport({
  resume,
  selfDescription,
  jobDescription,
}) {
  const prompt = `You must output JSON for an API. Rules:
- Output ONE JSON object only. No markdown, no code fences, no backticks, no explanation.
- Use ONLY these top-level keys (camelCase, exact spelling): matchScore, technicalQuestions, behavioralQuestions, skillGaps, preparationPlan, title.
- Do NOT use keys with spaces (wrong: "Match Score", "Technical Questions"). Those will be rejected.

Structure:
- matchScore: number 0-100
- technicalQuestions: array of objects { "question", "intention", "answer" } — use the key "answer", never "how_to_answer".
- behavioralQuestions: same shape as technicalQuestions.
- skillGaps: objects { "skill", "severity" } where severity is only "low", "medium", or "high". No extra fields.
- preparationPlan: objects { "day" (number), "focus", "tasks" (string array) } — use "day" and "focus", not "day_number" or "focus_area".
- title: string (suggest a concise title based on the job description, e.g. "Software Engineer at Google")

Every array entry must be a real JSON object, not a string containing JSON.
- You MUST populate technicalQuestions, behavioralQuestions, skillGaps, and preparationPlan with useful items. Do not return those four keys as empty arrays unless the inputs are completely empty.

Resume: ${resume}
Self description: ${selfDescription}
Job description: ${jobDescription}`;

  const config = {
    responseMimeType: "application/json",
  };
  // Optional: set GEMINI_INTERVIEW_USE_RESPONSE_SCHEMA=1 if you want schema-constrained decoding.
  // Without it, models less often return "valid but empty" arrays for large payloads.
  if (process.env.GEMINI_INTERVIEW_USE_RESPONSE_SCHEMA === "1") {
    config.responseSchema = zodToJsonSchema(interviewReportSchema, {
      $refStrategy: "none",
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config,
  });

  const parsed = JSON.parse(response.text);
  const report = normalizeRawInterviewReport(parsed);

  // Full object (nested arrays visible; avoids "[Array]" truncation in some consoles)
  console.log(
    "[interview-report] normalized JSON:\n",
    JSON.stringify(report, null, 2),
  );

  return report;
}

/**
 * Windows often throws spawn EFTYPE when the bundled Chromium is missing,
 * blocked, or not a valid PE executable. Prefer system Chrome/Edge or
 * PUPPETEER_EXECUTABLE_PATH (full path to chrome.exe / msedge.exe).
 */
async function launchBrowserForPdf() {
  const args = [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
  ];
  const execPath = process.env.PUPPETEER_EXECUTABLE_PATH?.trim();
  if (execPath) {
    return puppeteer.launch({
      headless: true,
      executablePath: execPath,
      args,
    });
  }
  if (process.platform === "win32") {
    try {
      return await puppeteer.launch({
        headless: true,
        channel: "msedge",
        args,
      });
    } catch {
      try {
        return await puppeteer.launch({
          headless: true,
          channel: "chrome",
          args,
        });
      } catch {
        /* fall through */
      }
    }
  }
  return puppeteer.launch({ headless: true, args });
}

async function generatePDFFromHTML(htmlContent) {
  const browser = await launchBrowserForPdf();
  const page = await browser.newPage();
  await page.setContent(htmlContent, { waitUntil: "domcontentloaded" });
  const pdfBuffer = await page.pdf({
    format: "A4",
    margin: {
      top: "20mm",
      bottom: "20mm",
      left: "15mm",
      right: "15mm",
    },
    
  });

  await browser.close();

  return pdfBuffer;
}

async function generateResumePDF({ resume, selfDescription, jobDescription }) {
  const resumePdfSchema = z.object({
    html: z
      .string()
      .describe(
        "The HTML content of the resume which can be converted to PDF using any library like puppeteer",
      ),
  });

  const prompt = `Generate resume for a candidate with the following details:
                        Resume: ${resume}
                        Self Description: ${selfDescription}
                        Job Description: ${jobDescription}

                        the response should be a JSON object with a single field "html" which contains the HTML content of the resume which can be converted to PDF using any library like puppeteer.
                        The resume should be tailored for the given job description and should highlight the candidate's strengths and relevant experience. The HTML content should be well-formatted and structured, making it easy to read and visually appealing.
                        The content of resume should be not sound like it's generated by AI and should be as close as possible to a real human-written resume.
                        you can highlight the content using some colors or different font styles but the overall design should be simple and professional.
                        The content should be ATS friendly, i.e. it should be easily parsable by ATS systems without losing important information.
                        The resume should not be so lengthy, it should ideally be 1-2 pages long when converted to PDF. Focus on quality rather than quantity and make sure to include all the relevant information that can increase the candidate's chances of getting an interview call for the given job description.
                    `;
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: zodToJsonSchema(resumePdfSchema),
    },
  });
  const jsonContent = JSON.parse(response.text);
  const pdfBuffer = await generatePDFFromHTML(jsonContent.html);

  return pdfBuffer;
}

module.exports = { generateInterviewReport, generateResumePDF };
