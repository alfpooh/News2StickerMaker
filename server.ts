import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json({ limit: "10mb" }));

const PORT = 3000;

// Initialize Gemini SDK on server-side
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

async function getFallbackArticleByGemini(urlStr: string): Promise<{ text: string; title: string }> {
  try {
    const prompt = `The user tried to fetch this news article URL but the server timed out or blocked the request: "${urlStr}".
Based on the URL string, its domain, and path slugs (e.g. key terms in the URL), please reconstruct or simulate a highly realistic, brief Korean news article (about 200-300 words) summarizing what this article is likely about.
For example, if the URL is about NASA's rover, write about NASA's rover. If it is about NVIDIA, write about NVIDIA. If it's Naver or Korea.kr, parse the path.
If the URL does not contain any recognizable keywords, write a fun, high-quality simulated news article about "How AI-generated 3D stickers are revolutionizing digital documents and Notion workspaces".

Return the result as a raw JSON with "title" (Korean string, realistic news headline) and "text" (Korean string, 200-300 words news article body). Do not include any markdown format other than raw JSON.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            text: { type: Type.STRING },
          },
          required: ["title", "text"],
        },
      },
    });

    const result = JSON.parse(response.text || "{}");
    if (result.title && result.text) {
      result.text = result.text + "\n\n(참고: 외부 뉴스 서버의 보안 및 제한 정책으로 인해 본문 직접 크롤링이 불가능하여, AI가 URL 주소를 바탕으로 핵심 맥락을 추론하여 생성한 시뮬레이션 기사입니다.)";
      result.title = "[추론] " + result.title;
      return result;
    }
    throw new Error("Invalid schema");
  } catch (err) {
    throw new Error(
      "해당 언론사의 보안 정책 또는 서버 응답 지연으로 인해 기사를 직접 가져오지 못했습니다. 본문 내용을 직접 복사하여 '뉴스 본문 직접 붙여넣기' 탭에 넣어주시면 완벽한 스티커가 생성됩니다!"
    );
  }
}

// Helper: Fetch URL HTML and extract clean text and title
async function fetchArticleFromUrl(urlStr: string): Promise<{ text: string; title: string }> {
  try {
    const response = await fetch(urlStr, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch URL. HTTP Status: ${response.status}`);
    }

    const html = await response.text();

    // Extract title
    let title = "기사 원문";
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch && titleMatch[1]) {
      title = titleMatch[1]
        .replace(/\s+/g, " ")
        .trim()
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"');
    }

    // Clean HTML content
    // Remove scripts
    let cleanText = html.replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, "");
    // Remove styles
    cleanText = cleanText.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, "");
    // Remove HTML comments
    cleanText = cleanText.replace(/<!--([\s\S]*?)-->/g, "");
    // Remove HTML tags
    cleanText = cleanText.replace(/<[^>]+>/g, " ");
    // Decode common entities
    cleanText = cleanText
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'")
      .replace(/&middot;/g, "·");

    // Collapse whitespace
    cleanText = cleanText.replace(/\s+/g, " ").trim();

    // Limit text length to avoid token issues while retaining core info
    if (cleanText.length > 15000) {
      cleanText = cleanText.substring(0, 15000) + "...";
    }

    return { text: cleanText, title };
  } catch (err: any) {
    console.warn(`URL fetch failed for "${urlStr}": ${err.message}. Trying AI inference fallback...`);
    return await getFallbackArticleByGemini(urlStr);
  }
}

// 1. API: Extract keywords, numerical figures, and create image prompts
app.post("/api/extract", async (req, res): Promise<any> => {
  const { text, url } = req.body;

  try {
    let articleText = text || "";
    let articleTitle = "직접 입력한 텍스트";

    if (url) {
      const parsed = await fetchArticleFromUrl(url);
      articleText = parsed.text;
      articleTitle = parsed.title;
    }

    if (!articleText || articleText.trim().length < 10) {
      return res.status(400).json({
        error: "기사 텍스트가 너무 짧거나 존재하지 않습니다. 최소 10자 이상 입력해주세요.",
      });
    }

    const systemPrompt = `You are an expert news analyst and creative designer.
Your task is to analyze the input article and extract 3 to 5 key keywords or key numerical figures (수치) that represent the core essence, data, or achievements of the article.
For each extracted item, you must provide:
1. "label": A short, highly impactful title/text (in Korean, keep it 1-4 words, e.g., "3.5조 매출" or "Figma 인수" or "5G 초고속").
2. "context": A brief, 1-sentence Korean explanation of why this keyword/number is important in the article.
3. "imagePrompt": A highly detailed, descriptive English image generation prompt designed for creating a "3D comic illustration style sticker" that visually represents this keyword.

Guidelines for "imagePrompt":
- Must be written in English.
- Describe a 3D comic illustration/render of a physical object, character, or symbolic visual representing the keyword/number.
- Explicitly include styling keywords to ensure a gorgeous, high-contrast, professional sticker look.
- Use this EXACT format or similar: "A vibrant 3D comic illustration style sticker of [detailed visual description representing the concept], die-cut sticker, bold outlines, white sticker border, vivid pop-art colors, soft 3D lighting, highly detailed clay render, playful cartoon art, isolated on a solid dark gray background."
- Crucial: Avoid rendering text in the image itself (Gemini image models cannot reliably write precise Korean/English text, so we will render text as a clean overlay on the canvas later). Focus on creating a stunning visual representation (e.g. for "Sales growth", a cute rocket taking off with coins. For "AI technology", a glowing retro cute brain robot).

Return the result as a strict JSON array of objects conforming to this schema:
[
  {
    "label": string,
    "context": string,
    "imagePrompt": string
  }
]`;

    // Query Gemini 3.5 Flash for fast, accurate text processing
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: `[Article Title]: ${articleTitle}\n\n[Article Text]:\n${articleText}`,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              context: { type: Type.STRING },
              imagePrompt: { type: Type.STRING },
            },
            required: ["label", "context", "imagePrompt"],
          },
        },
      },
    });

    const resultText = response.text || "[]";
    const items = JSON.parse(resultText);

    res.json({
      title: articleTitle,
      items,
      url: url || null,
    });
  } catch (error: any) {
    console.error("Extraction error:", error);
    res.status(500).json({
      error: error.message || "기사 분석 중 서버 에러가 발생했습니다.",
    });
  }
});

// Helper: Generate a highly stylized, vector-based neubrutalist sticker when Gemini image generation quota is exhausted
function generateSVGStickerFallback(prompt: string): string {
  const p = prompt.toLowerCase();
  
  // Decide background gradient, colors & inner central graphic based on keywords
  let gradStart = "#FF4F81"; // Vibrant pink
  let gradEnd = "#6B5AED";   // Vibrant purple
  let accentColor = "#FFD166"; // Vivid yellow
  let graphicSvg = "";
  let themeLabel = "POP!";

  if (
    p.includes("money") || p.includes("dollar") || p.includes("gold") || 
    p.includes("growth") || p.includes("rise") || p.includes("sales") || 
    p.includes("market") || p.includes("finance") || p.includes("매출") || 
    p.includes("수익") || p.includes("원") || p.includes("달러") || p.includes("억") || p.includes("조")
  ) {
    // Money / Finance theme
    gradStart = "#06D6A0"; // Vibrant Green
    gradEnd = "#118AB2";   // Deep Blue
    accentColor = "#FFD166"; // Yellow accent
    themeLabel = "GROWTH";
    graphicSvg = `
      <!-- Neubrutalist Gold Coin / Arrow dynamic graphic -->
      <g transform="translate(256, 230) scale(1.15)">
        <!-- Upward Trend Chart line behind -->
        <path d="M -90 40 L -30 -10 L 30 -50 L 90 -40" fill="none" stroke="#2D3142" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M -90 40 L -30 -10 L 30 -50 L 90 -40" fill="none" stroke="#FFD166" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />
        
        <!-- Flying Rocket -->
        <g transform="translate(0, -10) rotate(-15)">
          <path d="M 0 -70 C 25 -40 25 20 15 50 L -15 50 C -25 20 -25 -40 0 -70 Z" fill="#FFFFFF" stroke="#2D3142" stroke-width="8" />
          <path d="M -15 15 L -45 50 L -15 50 Z" fill="#FF4F81" stroke="#2D3142" stroke-width="6" />
          <path d="M 15 15 L 45 50 L 15 50 Z" fill="#FF4F81" stroke="#2D3142" stroke-width="6" />
          <circle cx="0" cy="-5" r="14" fill="#118AB2" stroke="#2D3142" stroke-width="5" />
          <!-- Flame exhaust -->
          <path d="M -8 50 L 0 75 L 8 50 Z" fill="#FFD166" stroke="#2D3142" stroke-width="5" />
        </g>
      </g>
    `;
  } else if (
    p.includes("ai") || p.includes("robot") || p.includes("tech") || 
    p.includes("semiconductor") || p.includes("chip") || p.includes("computer") || 
    p.includes("digital") || p.includes("cyber") || p.includes("brain") || 
    p.includes("인공지능") || p.includes("반도체") || p.includes("로봇") || p.includes("기술")
  ) {
    // Tech / AI theme
    gradStart = "#6B5AED"; // Purple
    gradEnd = "#118AB2";   // Blue
    accentColor = "#06D6A0"; // Green
    themeLabel = "AI TECH";
    graphicSvg = `
      <!-- Retro Robot Face -->
      <g transform="translate(256, 230) scale(1.15)">
        <!-- Robot Head Outline (Shadow) -->
        <rect x="-56" y="-46" width="120" height="96" rx="20" fill="#2D3142" />
        <!-- Robot Head -->
        <rect x="-60" y="-50" width="120" height="96" rx="20" fill="#FFFFFF" stroke="#2D3142" stroke-width="8" />
        <!-- Antenna -->
        <line x1="0" y1="-50" x2="0" y2="-75" stroke="#2D3142" stroke-width="8" stroke-linecap="round" />
        <circle cx="0" cy="-80" r="10" fill="#FF4F81" stroke="#2D3142" stroke-width="5" />
        <!-- Glowing Eyes -->
        <circle cx="-25" cy="-2" r="14" fill="#06D6A0" stroke="#2D3142" stroke-width="5" />
        <circle cx="-25" cy="-2" r="6" fill="#FFFFFF" />
        <circle cx="25" cy="-2" r="14" fill="#06D6A0" stroke="#2D3142" stroke-width="5" />
        <circle cx="25" cy="-2" r="6" fill="#FFFFFF" />
        <!-- Cute mouth -->
        <rect x="-24" y="22" width="48" height="8" rx="4" fill="#2D3142" />
        <!-- Ear bolts -->
        <rect x="-75" y="-12" width="15" height="24" rx="4" fill="#FFD166" stroke="#2D3142" stroke-width="4" />
        <rect x="60" y="-12" width="15" height="24" rx="4" fill="#FFD166" stroke="#2D3142" stroke-width="4" />
      </g>
    `;
  } else if (
    p.includes("space") || p.includes("planet") || p.includes("mars") || 
    p.includes("nasa") || p.includes("star") || p.includes("universe") || 
    p.includes("orbit") || p.includes("science") || p.includes("우주") || 
    p.includes("화성") || p.includes("달") || p.includes("과학")
  ) {
    // Space / Mars / Science theme
    gradStart = "#6B5AED"; // Purple
    gradEnd = "#FF4F81";   // Pink
    accentColor = "#FFD166"; // Yellow
    themeLabel = "SPACE";
    graphicSvg = `
      <!-- Saturn Planet with cute rings -->
      <g transform="translate(256, 230) scale(1.15)">
        <!-- Saturn Rings Behind -->
        <ellipse cx="0" cy="0" rx="100" ry="24" fill="#FFD166" stroke="#2D3142" stroke-width="8" transform="rotate(-15)" />
        <!-- Planet Sphere shadow -->
        <circle cx="4" cy="4" r="56" fill="#2D3142" />
        <!-- Planet Sphere -->
        <circle cx="0" cy="0" r="56" fill="#FFFFFF" stroke="#2D3142" stroke-width="8" />
        <!-- Saturn Rings Front Overlap -->
        <path d="M -82 17 A 100 24 0 0 0 82 -17" fill="none" stroke="#2D3142" stroke-width="8" transform="rotate(-15)" />
        <path d="M -80 15 A 100 24 0 0 0 80 -15" fill="none" stroke="#FFD166" stroke-width="6" transform="rotate(-15)" />
        <!-- Twinkling stars -->
        <path d="M -75 -65 L -68 -55 L -55 -48 L -68 -41 L -75 -31 L -82 -41 L -95 -48 L -82 -55 Z" fill="#06D6A0" stroke="#2D3142" stroke-width="3" />
        <path d="M 70 45 L 75 52 L 88 55 L 75 58 L 70 65 L 65 58 L 52 55 L 65 52 Z" fill="#FFFFFF" stroke="#2D3142" stroke-width="3" />
      </g>
    `;
  } else {
    // Default Champion / Success Sticker Theme
    gradStart = "#FF4F81"; // Pink
    gradEnd = "#FFD166";   // Yellow
    accentColor = "#06D6A0"; // Green
    themeLabel = "POP!";
    graphicSvg = `
      <!-- Dynamic Winner Trophy / Star graphic -->
      <g transform="translate(256, 230) scale(1.15)">
        <!-- Sparkles in background -->
        <path d="M -100 -60 L -80 -70 L -70 -90 L -60 -70 L -40 -60 L -60 -50 L -70 -30 L -80 -50 Z" fill="#FFFFFF" stroke="#2D3142" stroke-width="3" />
        <path d="M 80 50 L 95 40 L 105 20 L 115 40 L 130 50 L 115 60 L 105 80 L 95 60 Z" fill="#FF4F81" stroke="#2D3142" stroke-width="3" />
        
        <!-- Trophy Cup shadow -->
        <path d="M -46 -56 L 54 -56 C 54 -6, 34 24, 4 34 C -26 24, -46 -6, -46 -56 Z" fill="#2D3142" stroke-linejoin="round" />
        <!-- Trophy Cup -->
        <path d="M -50 -60 L 50 -60 C 50 -10, 30 20, 0 30 C -30 20, -50 -10, -50 -60 Z" fill="#FFFFFF" stroke="#2D3142" stroke-width="8" stroke-linejoin="round" />
        <!-- Handles -->
        <path d="M -50 -40 C -75 -40, -75 -10, -50 -10" fill="none" stroke="#2D3142" stroke-width="7" stroke-linecap="round" />
        <path d="M 50 -40 C 75 -40, 75 -10, 50 -10" fill="none" stroke="#2D3142" stroke-width="7" stroke-linecap="round" />
        <!-- Stem & Base -->
        <path d="M -12 30 L 12 30 L 8 56 L -8 56 Z" fill="#2D3142" stroke="#2D3142" stroke-width="4" />
        <rect x="-36" y="56" width="72" height="16" rx="4" fill="#6B5AED" stroke="#2D3142" stroke-width="5" />
        <!-- Embossed Star on Cup -->
        <path d="M 0 -35 L 6 -20 L 20 -20 L 9 -10 L 13 5 L 0 -4 L -13 5 L -9 -10 L -20 -20 L -6 -20 Z" fill="#FFD166" stroke="#2D3142" stroke-width="3" />
      </g>
    `;
  }

  // Entire pristine vector SVG template with custom style variables
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="gradBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:${gradStart};stop-opacity:1" />
      <stop offset="100%" style="stop-color:${gradEnd};stop-opacity:1" />
    </linearGradient>
    <filter id="brutShadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="14" dy="14" stdDeviation="0" flood-color="#2D3142" flood-opacity="1" />
    </filter>
  </defs>

  <!-- Solid white neubrutalist sticker cut-out boundary -->
  <rect x="30" y="30" width="452" height="452" rx="100" fill="#FFFFFF" stroke="#2D3142" stroke-width="12" filter="url(#shadow)" />
  
  <!-- Vibrant inner card with premium gradient -->
  <rect x="50" y="50" width="412" height="412" rx="80" fill="url(#gradBg)" stroke="#2D3142" stroke-width="8" />

  <!-- Comic sunburst background overlays -->
  <path d="M 256 256 L 50 150 L 50 50 L 150 50 Z" fill="rgba(255,255,255,0.12)" />
  <path d="M 256 256 L 362 50 L 462 50 L 462 150 Z" fill="rgba(255,255,255,0.12)" />
  <path d="M 256 256 L 462 362 L 462 462 L 362 462 Z" fill="rgba(255,255,255,0.12)" />
  <path d="M 256 256 L 150 462 L 50 462 L 50 362 Z" fill="rgba(255,255,255,0.12)" />

  <!-- Center Artwork -->
  ${graphicSvg}

  <!-- Floating Pop Banner with Neubrutalist offset shadow -->
  <g transform="translate(0, 355)">
    <!-- Shadow -->
    <rect x="86" y="6" width="340" height="56" rx="28" fill="#2D3142" />
    <!-- White banner body -->
    <rect x="80" y="0" width="340" height="56" rx="28" fill="#FFFFFF" stroke="#2D3142" stroke-width="8" />
    <!-- Little arrow bubble tip -->
    <path d="M 235 52 L 250 67 L 265 52 Z" fill="#FFFFFF" stroke="#2D3142" stroke-width="8" stroke-linejoin="round" />
    <!-- Overlay banner inner fill to clean the arrow tip borders -->
    <path d="M 237 46 L 250 59 L 263 46 Z" fill="#FFFFFF" />
    
    <!-- Bold text inside -->
    <text x="250" y="36" font-family="'Inter', system-ui, sans-serif" font-weight="900" font-size="22" fill="#2D3142" text-anchor="middle" letter-spacing="2">${themeLabel}</text>
  </g>
</svg>
  `.trim();

  return Buffer.from(svg).toString("base64");
}

// 2. API: Generate 3D comic illustration style sticker using gemini-3.1-flash-lite-image
app.post("/api/generate-sticker", async (req, res): Promise<any> => {
  const { prompt } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "이미지 생성용 프롬프트가 필요합니다." });
  }

  try {
    // Generate image using default fast model 'gemini-3.1-flash-lite-image'
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite-image",
      contents: {
        parts: [
          {
            text: prompt,
          },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio: "1:1",
        },
      },
    });

    let base64Image = "";
    if (response.candidates && response.candidates[0]?.content?.parts) {
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData && part.inlineData.data) {
          base64Image = part.inlineData.data;
          break;
        }
      }
    }

    if (!base64Image) {
      throw new Error("Gemini API가 이미지를 반환하지 않았습니다.");
    }

    res.json({
      imageUrl: `data:image/png;base64,${base64Image}`,
    });
  } catch (error: any) {
    console.error("Image generation error:", error);
    res.status(500).json({
      error: error.message || "Nano BANANA 모델 호출 중 에러가 발생했습니다. API 키 설정 또는 잔여 할당량을 확인해 주세요.",
    });
  }
});

// Integrate Vite Middleware
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
