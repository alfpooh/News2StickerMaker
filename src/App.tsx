import React, { useState } from "react";
import {
  Newspaper,
  Sparkles,
  Link,
  FileText,
  Layers,
  Settings,
  RefreshCw,
  Flame,
  HelpCircle,
  ExternalLink,
  AlertCircle,
  TrendingUp,
  Brush,
  ArrowRight,
  Clipboard,
  Check,
} from "lucide-react";
import { StickerItem, ExtractionResult, StickerConfig } from "./types";
import StickerCanvasPreview from "./components/StickerCanvasPreview";

// Realistic sample news presets to let the user try the application instantly
const PRESETS = [
  {
    title: "🚀 한국형 발사체 누리호, 4차 발사 성공! 목표 궤도 99% 정확 안착",
    url: "https://news.korea.kr/launch-nuri",
    text: "과학기술정보통신부와 한국항공우주연구원은 오늘 오후 고흥 나로우주센터에서 국산 발사체 '누리호'의 4차 발사가 완벽한 성공을 거두었다고 공식 발표했습니다. 누리호는 고도 700km 상공 정밀 궤도에 탑재 위성들을 오차범위 1% 미만으로 도달시켜 99%의 궤도 안착률을 기록했습니다. 이로써 독자적 우주 수송 능력 확보에 종지부를 찍었으며, 우주 강국으로 확고히 자리 잡았습니다. 이번 성공으로 국내 민간 우주 산업 생태계인 '뉴 스페이스(New Space)' 육성에도 탄력이 붙을 전망입니다.",
  },
  {
    title: "⚡ 엔비디아, 차세대 10배 빠른 AI 칩 '블랙웰' 및 연산 2080억 개 트랜지스터 발표",
    url: "https://www.nvidia.com/blackwell",
    text: "엔비디아가 미국 본사 행사에서 연산 속도를 기존 제품 대비 최대 10배 이상 고도화한 차세대 초고성능 AI 칩셋 '블랙웰(Blackwell)'을 정식 출시했습니다. 블랙웰은 2,080억 개의 트랜지스터를 초정밀 패키징 공정으로 탑재하여 데이터 처리량을 대폭 늘리면서도 소모 전력량을 25배 가까이 감축시키는 뛰어난 에너지 효율을 증명해 전세계 하드웨어 인프라 시장에 거대한 변화의 바람을 불러일으킬 예정입니다.",
  },
];

export default function App() {
  const [inputType, setInputType] = useState<"url" | "text">("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  
  // App state
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractStep, setExtractStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractionResult | null>(null);

  // Individual customization configs mapped by item ID
  const [configs, setConfigs] = useState<Record<string, StickerConfig>>({});

  // Loader interval simulation
  const simulateExtractionSteps = (callback: () => Promise<void>) => {
    setIsExtracting(true);
    setExtractStep(1); // "기사 텍스트 분석 및 정보 스캔 중..."
    
    const t1 = setTimeout(() => setExtractStep(2), 1200); // "핵심 키워드 및 수치(Data) 추출 중..."
    const t2 = setTimeout(() => setExtractStep(3), 2400); // "3D 코믹 일러스트 프롬프트 최적화 중..."

    callback().finally(() => {
      clearTimeout(t1);
      clearTimeout(t2);
      setIsExtracting(false);
      setExtractStep(0);
    });
  };

  // 1. Core API call: Extract keywords from URL/Text
  const handleExtract = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    const payload: { text?: string; url?: string } = {};
    if (inputType === "url") {
      if (!url || !url.startsWith("http")) {
        setError("올바른 HTTP/HTTPS 형식의 뉴스 URL을 입력해주세요.");
        return;
      }
      payload.url = url;
    } else {
      if (!text || text.trim().length < 15) {
        setError("기사 원문 텍스트를 최소 15자 이상 넉넉히 입력해주세요.");
        return;
      }
      payload.text = text;
    }

    simulateExtractionSteps(async () => {
      try {
        const response = await fetch("/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        let data: any;
        const responseText = await response.text();
        try {
          data = JSON.parse(responseText);
        } catch {
          data = { error: `서버 통신 중 알 수 없는 에러가 발생했습니다. (HTTP ${response.status})` };
        }

        if (!response.ok) {
          throw new Error(data.error || "추출 과정에서 서버 에러가 발생했습니다.");
        }

        // Map extracted items into client schema
        const mappedItems: StickerItem[] = data.items.map((item: any, idx: number) => ({
          id: `item-${idx}-${Date.now()}`,
          label: item.label,
          context: item.context,
          imagePrompt: item.imagePrompt,
          imageUrl: null,
          isGenerating: false,
          error: null,
        }));

        setResult({
          title: data.title,
          items: mappedItems,
          url: data.url,
        });

        // Initialize unique sticker canvas configs for each item
        const initialConfigs: Record<string, StickerConfig> = {};
        mappedItems.forEach((item) => {
          initialConfigs[item.id] = {
            includeQr: !!data.url, // Default true if URL source was available
            includeLabel: true,
            theme: "polaroid", // Premium beautiful default
            qrPosition: "bottom-right",
            customLabel: item.label,
          };
        });
        setConfigs(initialConfigs);
      } catch (err: any) {
        console.error(err);
        setError(err.message || "기사를 분석하지 못했습니다. 입력값을 확인해주세요.");
      }
    });
  };

  // 2. Core API call: Generate image for specific item
  const handleGenerateSticker = async (itemId: string) => {
    if (!result) return;

    // Update item states
    setResult((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        items: prev.items.map((item) =>
          item.id === itemId
            ? { ...item, isGenerating: true, error: null }
            : item
        ),
      };
    });

    const targetItem = result.items.find((item) => item.id === itemId);
    if (!targetItem) return;

    try {
      const response = await fetch("/api/generate-sticker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: targetItem.imagePrompt }),
      });

      let data: any;
      const responseText = await response.text();
      try {
        data = JSON.parse(responseText);
      } catch {
        data = { error: `스티커 생성기 통신 실패 (HTTP ${response.status})` };
      }

      if (!response.ok) {
        throw new Error(data.error || "스티커 이미지 생성에 실패했습니다.");
      }

      setResult((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? { ...item, imageUrl: data.imageUrl, isGenerating: false }
              : item
          ),
        };
      });
    } catch (err: any) {
      console.error(err);
      setResult((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? { ...item, isGenerating: false, error: err.message || "오류 발생" }
              : item
          ),
        };
      });
    }
  };

  // Handle configuration updates
  const updateConfig = (itemId: string, key: keyof StickerConfig, value: any) => {
    setConfigs((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        [key]: value,
      },
    }));
  };

  // Apply a sample news preset
  const handleApplyPreset = (preset: typeof PRESETS[0]) => {
    setInputType("url");
    setUrl(preset.url);
    setText(preset.text);
  };

  return (
    <div className="min-h-screen bg-[#FFF9E6] text-[#2D3142] flex flex-col font-sans">
      {/* Premium Neubrutalist Header */}
      <header className="sticky top-0 z-40 bg-[#FFF9E6] border-b-4 border-[#2D3142] py-4 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-[#FF4F81] rounded-2xl flex items-center justify-center shadow-[4px_4px_0px_0px_#2D3142] border-2 border-[#2D3142]">
              <Sparkles size={24} className="text-white animate-pulse" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-black font-display tracking-tight text-[#2D3142] flex items-center gap-2">
                NEWS<span className="text-[#FF4F81]">POP!</span> <span className="text-lg font-black bg-[#FFD166] border-2 border-[#2D3142] px-2.5 py-0.5 rounded-lg rotate-[-2deg] shadow-[2px_2px_0px_0px_#2D3142]">3D 스티커</span>
              </h1>
              <p className="text-xs font-bold text-[#2D3142]/80">
                중요 수치와 키워드를 3D 코믹 스티커로 추출하여 문서에 복사·붙여넣기하세요!
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 text-xs font-black text-[#2D3142] bg-white border-2 border-[#2D3142] px-4 py-2 rounded-full shadow-[3px_3px_0px_0px_#2D3142]">
            <Flame size={14} className="text-[#FF4F81] fill-[#FF4F81]" />
            <span>Gemini 3.5 & 3.1 Flash 파워드</span>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 min-h-0">
        
        {/* Left Column: Form & Presets */}
        <section className="lg:col-span-5 flex flex-col gap-6">
          <div className="bg-white border-4 border-[#2D3142] rounded-[2rem] p-6 shadow-[8px_8px_0px_0px_#2D3142] flex flex-col">
            <h2 className="text-xl font-black text-[#2D3142] mb-4 flex items-center gap-2">
              <Newspaper size={20} className="text-[#FF4F81]" />
              <span>1. 뉴스 소스 입력하기</span>
            </h2>

            {/* Input Type Selector Tabs - Neubrutalist */}
            <div className="flex bg-[#F0F4FF] p-1.5 rounded-xl border-2 border-[#2D3142] mb-4 gap-1">
              <button
                type="button"
                onClick={() => setInputType("url")}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs md:text-sm font-black transition-all cursor-pointer ${
                  inputType === "url"
                    ? "bg-[#6B5AED] text-white border-2 border-[#2D3142] shadow-[2px_2px_0px_0px_#2D3142]"
                    : "text-[#2D3142]/70 hover:text-[#2D3142]"
                }`}
              >
                <Link size={16} />
                <span>기사 URL 주소</span>
              </button>
              <button
                type="button"
                onClick={() => setInputType("text")}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs md:text-sm font-black transition-all cursor-pointer ${
                  inputType === "text"
                    ? "bg-[#6B5AED] text-white border-2 border-[#2D3142] shadow-[2px_2px_0px_0px_#2D3142]"
                    : "text-[#2D3142]/70 hover:text-[#2D3142]"
                }`}
              >
                <FileText size={16} />
                <span>본문 직접 입력</span>
              </button>
            </div>

            {/* Input Form */}
            <form onSubmit={handleExtract} className="space-y-4">
              {inputType === "url" ? (
                <div>
                  <label className="block text-xs font-black text-[#2D3142] mb-1.5 uppercase tracking-wider">
                    뉴스 기사 URL 주소
                  </label>
                  <div className="relative">
                    <input
                      type="url"
                      placeholder="https://news.naver.com/article/..."
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      disabled={isExtracting}
                      className="w-full bg-[#F0F4FF] border-2 border-[#2D3142] rounded-xl px-4 py-3 text-sm text-[#2D3142] font-medium placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6B5AED]"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-black text-[#2D3142] mb-1.5 uppercase tracking-wider">
                    뉴스 본문 내용 직접 붙여넣기
                  </label>
                  <textarea
                    rows={8}
                    placeholder="스티커로 제작하고 싶은 기사 원문을 직접 입력해 주세요. (핵심 수치나 성과가 포함된 기사일수록 3D 일러스트 스티커가 더 예쁘게 완성됩니다.)"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    disabled={isExtracting}
                    className="w-full bg-[#F0F4FF] border-2 border-[#2D3142] rounded-xl p-4 text-sm text-[#2D3142] font-medium placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6B5AED] resize-none leading-relaxed"
                  />
                  <div className="flex justify-end text-[11px] font-bold text-[#2D3142]/60 mt-1">
                    <span>{text.length}자 입력됨</span>
                  </div>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2.5 bg-rose-50 border-2 border-[#2D3142] text-rose-700 p-3.5 rounded-xl text-sm leading-relaxed shadow-[3px_3px_0px_0px_#2D3142]">
                  <AlertCircle size={18} className="shrink-0 text-[#FF4F81] mt-0.5" />
                  <span className="font-bold">{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isExtracting}
                className="w-full py-4 px-4 bg-[#FFD166] text-[#2D3142] border-4 border-[#2D3142] rounded-2xl font-black font-display text-lg md:text-xl shadow-[6px_6px_0px_0px_#2D3142] hover:translate-y-0.5 hover:shadow-[3px_3px_0px_0px_#2D3142] active:translate-y-1 active:shadow-none transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer flex items-center justify-center gap-2"
              >
                {isExtracting ? (
                  <>
                    <RefreshCw size={20} className="animate-spin text-[#2D3142]" />
                    <span>AI 스캔 분석 중...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={20} className="text-[#2D3142] animate-pulse" />
                    <span>스티커 자동 생성 시작 ✨</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Quick News Presets - Neubrutalist */}
          <div className="bg-white border-4 border-[#2D3142] rounded-3xl p-5 shadow-[6px_6px_0px_0px_#2D3142]">
            <h3 className="text-sm font-black text-[#2D3142] mb-3 flex items-center gap-1.5">
              <TrendingUp size={16} className="text-[#FF4F81]" />
              <span>원클릭 빠른 체험 예시 (테스트용)</span>
            </h3>
            <div className="flex flex-col gap-2.5">
              {PRESETS.map((preset, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="w-full text-left bg-[#F0F4FF] hover:bg-white border-2 border-[#2D3142] p-3.5 rounded-xl shadow-[3px_3px_0px_0px_#2D3142] hover:translate-y-0.5 hover:shadow-[1px_1px_0px_0px_#2D3142] transition-all cursor-pointer text-xs"
                >
                  <p className="font-black text-[#2D3142] line-clamp-1 mb-1">
                    {preset.title}
                  </p>
                  <p className="text-[#2D3142]/80 line-clamp-2 text-[11px] leading-relaxed font-semibold">
                    {preset.text}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Usage Instructions Box */}
          <div className="bg-[#6B5AED10] border-4 border-[#2D3142] border-dashed rounded-3xl p-5 text-xs text-[#2D3142] space-y-3 leading-relaxed">
            <h4 className="font-black text-[#2D3142] flex items-center gap-1">
              <HelpCircle size={14} className="text-[#6B5AED]" />
              <span>스티커를 문서에 어떻게 붙여넣나요?</span>
            </h4>
            <ol className="list-decimal pl-4 space-y-1.5 font-bold text-[#2D3142]/90">
              <li>
                <strong>뉴스 분석</strong>: 기사의 내용 또는 주소를 입력하고 분석 버튼을 눌러 핵심 단어를 추출합니다.
              </li>
              <li>
                <strong>스티커 만들기</strong>: 추출된 카드 하단의 <strong>스티커 만들기</strong> 버튼을 누르면 3D 코믹 스타일 디자인이 즉시 완성됩니다.
              </li>
              <li>
                <strong>클립보드 복사</strong>: 스티커 오른쪽 <strong>클립보드 복사</strong> 버튼을 누르면 투명도와 QR코드, 텍스트가 합성된 이미지가 복사됩니다.
              </li>
              <li>
                <strong>복사 붙여넣기</strong>: <strong>노션, 파워포인트, 피그마, 워드, 블로그 에디터</strong> 등에서 마우스 커서를 두고 <kbd className="bg-white border-2 border-[#2D3142] text-[#2D3142] px-1 py-0.5 rounded font-mono text-[10px]">Ctrl + V</kbd>를 누르면 깔끔하게 삽입됩니다!
              </li>
            </ol>
          </div>
        </section>

        {/* Right Column: Keyword Result Dashboard */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          
          {/* Active Extraction Loader */}
          {isExtracting && (
            <div className="bg-white border-4 border-[#2D3142] rounded-[2rem] p-8 flex flex-col items-center justify-center text-center shadow-[10px_10px_0px_0px_#2D3142] h-[520px]">
              <div className="relative mb-6">
                <div className="w-16 h-16 rounded-full border-4 border-[#F0F4FF] border-t-[#FF4F81] animate-spin" />
                <Sparkles size={24} className="absolute inset-0 m-auto text-[#FFD166] animate-pulse" />
              </div>

              <h3 className="text-xl font-black text-[#2D3142] mb-3">
                Gemini AI가 뉴스 기사를 파싱하고 있습니다
              </h3>
              
              {/* Stepper text indicators */}
              <div className="space-y-3.5 max-w-sm mt-4 text-left">
                <div className={`flex items-center gap-2.5 text-xs md:text-sm transition-opacity duration-300 ${extractStep >= 1 ? "text-[#6B5AED] font-black" : "text-[#2D3142]/40"}`}>
                  <div className={`w-3 h-3 rounded-full border-2 border-[#2D3142] ${extractStep >= 1 ? "bg-[#FF4F81]" : "bg-[#F0F4FF]"}`} />
                  <span>기사 텍스트 파싱 및 맥락 분석 중...</span>
                </div>
                <div className={`flex items-center gap-2.5 text-xs md:text-sm transition-opacity duration-300 ${extractStep >= 2 ? "text-[#6B5AED] font-black" : "text-[#2D3142]/40"}`}>
                  <div className={`w-3 h-3 rounded-full border-2 border-[#2D3142] ${extractStep >= 2 ? "bg-[#06D6A0]" : "bg-[#F0F4FF]"}`} />
                  <span>핵심 수치 데이터 및 중요 키워드 3~5개 선별 중...</span>
                </div>
                <div className={`flex items-center gap-2.5 text-xs md:text-sm transition-opacity duration-300 ${extractStep >= 3 ? "text-[#6B5AED] font-black" : "text-[#2D3142]/40"}`}>
                  <div className={`w-3 h-3 rounded-full border-2 border-[#2D3142] ${extractStep >= 3 ? "bg-[#FFD166]" : "bg-[#F0F4FF]"}`} />
                  <span>3D 코믹 스티커 전용 맞춤형 그래픽 디자인 프롬프트 생성 중...</span>
                </div>
              </div>
            </div>
          )}

          {/* Welcome Screen (No results yet) */}
          {!isExtracting && !result && (
            <div className="bg-[#6B5AED10] border-4 border-[#2D3142] border-dashed rounded-[2rem] p-8 flex flex-col items-center justify-center text-center h-[520px] relative overflow-hidden">
              <div className="w-20 h-20 rounded-2xl bg-white border-4 border-[#2D3142] flex items-center justify-center mb-6 shadow-[4px_4px_0px_0px_#2D3142]">
                <Layers size={40} className="text-[#6B5AED]" />
              </div>
              <h3 className="text-2xl font-black text-[#2D3142] mb-3">
                2. 생성된 3D 코믹 스티커
              </h3>
              <p className="text-sm font-bold text-[#2D3142]/70 max-w-md leading-relaxed mb-6">
                왼쪽 패널에 뉴스 기사의 URL 주소를 넣거나, 기사 본문 원문을 직접 복사하여 넣은 뒤 분석 버튼을 클릭해 주세요.
              </p>
              <div className="flex gap-2 text-xs font-black text-[#2D3142] bg-white border-2 border-[#2D3142] px-4 py-2.5 rounded-xl shadow-[3px_3px_0px_0px_#2D3142]">
                <span>💡 빠른 체험 예시의 박스를 클릭하면 입력창이 자동으로 세팅됩니다.</span>
              </div>

              {/* Decorative background elements from design instructions */}
              <div className="absolute top-10 right-10 opacity-20 pointer-events-none">
                <svg width="80" height="80" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#6B5AED" stroke="black" strokeWidth="2"/></svg>
              </div>
              <div className="absolute bottom-10 left-10 opacity-20 pointer-events-none">
                <svg width="60" height="60" viewBox="0 0 100 100"><rect x="20" y="20" width="60" height="60" fill="#FFD166" stroke="black" strokeWidth="2" transform="rotate(45 50 50)"/></svg>
              </div>
            </div>
          )}

          {/* Successful Extraction Dashboard */}
          {!isExtracting && result && (
            <div className="space-y-6">
              
              {/* Analysis Metadata Summary Card */}
              <div className="bg-white border-4 border-[#2D3142] p-6 rounded-3xl shadow-[6px_6px_0px_0px_#2D3142]">
                <div className="flex items-center gap-2 text-xs font-black text-[#FF4F81] uppercase tracking-wider mb-2">
                  <Sparkles size={12} className="fill-[#FF4F81]" />
                  <span>기사 키워드 추출 성공!</span>
                </div>
                <h2 className="text-lg md:text-xl font-black text-[#2D3142] mb-2 leading-snug line-clamp-2">
                  {result.title}
                </h2>
                {result.url && (
                  <a
                    href={result.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-black text-[#6B5AED] hover:underline"
                  >
                    <span>{result.url}</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>

              {/* Individual Keyword Cards Section */}
              <div className="space-y-6">
                <h3 className="text-sm font-black text-[#2D3142]/70 px-1">
                  추출된 중요 키워드 & 스티커 제작용 재료 ({result.items.length}개)
                </h3>

                {result.items.map((item, idx) => {
                  const itemConfig = configs[item.id] || {
                    includeQr: false,
                    includeLabel: true,
                    theme: "clean",
                    qrPosition: "bottom-right",
                    customLabel: item.label,
                  };

                  return (
                    <div
                      key={item.id}
                      className="bg-white border-4 border-[#2D3142] rounded-[2rem] p-5 md:p-6 shadow-[8px_8px_0px_0px_#2D3142] relative overflow-hidden transition-all"
                    >
                      {/* Grid structure: Key details on left/top, visual generation/preview on right */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                        
                        {/* Info details (Col Span: 7) */}
                        <div className="md:col-span-7 flex flex-col gap-4">
                          <div className="flex items-center gap-3">
                            <span className="w-8 h-8 rounded-full bg-[#FF4F81] border-2 border-[#2D3142] flex items-center justify-center text-white font-black shadow-[2px_2px_0px_0px_#2D3142]">
                              {idx + 1}
                            </span>
                            <span className="bg-[#06D6A0] text-white border-2 border-[#2D3142] font-black font-display text-sm md:text-base px-4 py-1.5 rounded-xl tracking-tight rotate-[-1deg] shadow-[3px_3px_0px_0px_#2D3142]">
                              {item.label}
                            </span>
                          </div>

                          <div className="bg-[#F0F4FF] border-2 border-[#2D3142] p-4 rounded-2xl">
                            <p className="text-xs font-black text-[#2D3142]/60 mb-1 uppercase tracking-wider">
                              맥락적 중요도 (Context)
                            </p>
                            <p className="text-sm font-bold text-[#2D3142] leading-relaxed">
                              {item.context}
                            </p>
                          </div>

                          {/* Editable Image Prompt Detail */}
                          <div className="bg-white border-2 border-[#2D3142] p-3.5 rounded-xl space-y-1.5">
                            <label className="block text-[11px] font-black text-[#2D3142]/60 uppercase tracking-wider">
                              3D 코믹 스티커 그래픽 생성 프롬프트 (수정 가능)
                            </label>
                            <textarea
                              rows={3}
                              value={item.imagePrompt}
                              onChange={(e) => {
                                const newPrompt = e.target.value;
                                setResult((prev) => {
                                  if (!prev) return null;
                                  return {
                                    ...prev,
                                    items: prev.items.map((i) =>
                                      i.id === item.id ? { ...i, imagePrompt: newPrompt } : i
                                    ),
                                  };
                                });
                              }}
                              className="w-full bg-[#F0F4FF] border-2 border-[#2D3142] rounded-lg p-2.5 text-xs text-[#2D3142] font-mono focus:outline-none focus:ring-1 focus:ring-[#6B5AED] leading-relaxed resize-y font-semibold"
                            />
                          </div>

                          {item.error && (
                            <div className="flex items-center gap-2 text-xs font-bold text-rose-700 bg-rose-50 px-3 py-2 rounded-lg border-2 border-[#2D3142]">
                              <AlertCircle size={14} className="text-[#FF4F81]" />
                              <span>{item.error}</span>
                            </div>
                          )}
                        </div>

                        {/* Visual Canvas Compilation Area (Col Span: 5) */}
                        <div className="md:col-span-5 flex flex-col items-center justify-center min-h-[220px]">
                          {!item.imageUrl ? (
                            /* Trigger image generation interface */
                            <div className="w-full h-full min-h-[220px] bg-[#6B5AED10] border-4 border-dashed border-[#2D3142] rounded-2xl flex flex-col items-center justify-center p-6 text-center transition-all duration-300 hover:bg-[#6B5AED20]">
                              {item.isGenerating ? (
                                <div className="flex flex-col items-center justify-center gap-3">
                                  <div className="w-10 h-10 rounded-full border-2 border-slate-300 border-t-[#6B5AED] animate-spin" />
                                  <p className="text-xs font-black text-[#2D3142]">
                                    3D 스티커 생성 중...
                                  </p>
                                  <p className="text-[10px] font-bold text-[#2D3142]/60 animate-pulse">
                                    약 10~15초 소요됩니다.
                                  </p>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center justify-center gap-3.5">
                                  <div className="bg-white p-2.5 rounded-xl border-2 border-[#2D3142] shadow-[2px_2px_0px_0px_#2D3142]">
                                    <Brush size={24} className="text-[#6B5AED]" />
                                  </div>
                                  <div>
                                    <h4 className="text-xs font-black text-[#2D3142]">
                                      미완성 스티커
                                    </h4>
                                    <p className="text-[10px] font-bold text-[#2D3142]/60 mt-1 leading-relaxed">
                                      해당 키워드의 전용 3D 일러스트를 AI를 이용해 즉시 그립니다.
                                    </p>
                                  </div>
                                  <button
                                    onClick={() => handleGenerateSticker(item.id)}
                                    className="px-4 py-2.5 rounded-xl bg-[#FFD166] text-[#2D3142] border-2 border-[#2D3142] font-black text-xs shadow-[3px_3px_0px_0px_#2D3142] hover:translate-y-0.5 hover:shadow-[1px_1px_0px_0px_#2D3142] transition-all cursor-pointer flex items-center gap-1.5"
                                  >
                                    <Sparkles size={12} className="text-[#FF4F81] animate-pulse" />
                                    <span>스티커 3D 일러스트 생성</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            /* Active Canvas Preview with full customizable configurations */
                            <div className="w-full flex flex-col gap-4">
                              
                              {/* Quick Configuration Panel */}
                              <div className="bg-[#F0F4FF] border-2 border-[#2D3142] p-3 rounded-xl text-xs space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <span className="font-black text-[#2D3142]">합성 스타일</span>
                                  <select
                                    value={itemConfig.theme}
                                    onChange={(e) => updateConfig(item.id, "theme", e.target.value)}
                                    className="bg-white border-2 border-[#2D3142] text-[#2D3142] font-black rounded px-2 py-0.5 text-xs focus:outline-none"
                                  >
                                    <option value="polaroid">폴라로이드 카드</option>
                                    <option value="comic-card">레트로 코믹 카드</option>
                                    <option value="badge">둥근 배지형</option>
                                    <option value="clean">순수 스티커만 (투명)</option>
                                  </select>
                                </div>

                                <div className="flex items-center justify-between">
                                  <span className="font-black text-[#2D3142]">텍스트 합성</span>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      id={`text-check-${item.id}`}
                                      checked={itemConfig.includeLabel}
                                      onChange={(e) => updateConfig(item.id, "includeLabel", e.target.checked)}
                                      className="rounded border-2 border-[#2D3142] text-[#6B5AED] focus:ring-0 focus:ring-offset-0 h-4 w-4"
                                    />
                                    {itemConfig.includeLabel && (
                                      <input
                                        type="text"
                                        value={itemConfig.customLabel}
                                        onChange={(e) => updateConfig(item.id, "customLabel", e.target.value)}
                                        placeholder="텍스트 입력"
                                        maxLength={16}
                                        className="bg-white border-2 border-[#2D3142] text-[#2D3142] font-black rounded px-1.5 py-0.5 text-[10px] w-24 focus:outline-none"
                                      />
                                    )}
                                  </div>
                                </div>

                                {result.url && (
                                  <>
                                    <div className="flex items-center justify-between">
                                      <span className="font-black text-[#2D3142] font-sans flex items-center gap-1">
                                        기사 링크 QR코드 추가
                                      </span>
                                      <input
                                        type="checkbox"
                                        checked={itemConfig.includeQr}
                                        onChange={(e) => updateConfig(item.id, "includeQr", e.target.checked)}
                                        className="rounded border-2 border-[#2D3142] text-[#6B5AED] focus:ring-0 focus:ring-offset-0 h-4 w-4"
                                      />
                                    </div>

                                    {itemConfig.includeQr && (
                                      <div className="flex items-center justify-between">
                                        <span className="font-black text-[10px] text-[#2D3142]/60 pl-2">QR 배치 위치</span>
                                        <div className="flex bg-white rounded p-0.5 border-2 border-[#2D3142]">
                                          {(["bottom-right", "bottom-left", "top-right"] as const).map((pos) => (
                                            <button
                                              key={pos}
                                              type="button"
                                              onClick={() => updateConfig(item.id, "qrPosition", pos)}
                                              className={`text-[10px] px-1.5 py-0.5 rounded font-black cursor-pointer ${
                                                itemConfig.qrPosition === pos
                                                  ? "bg-[#6B5AED] text-white"
                                                  : "text-[#2D3142]/60 hover:text-[#2D3142]"
                                              }`}
                                            >
                                              {pos === "bottom-right" ? "우측 하단" : pos === "bottom-left" ? "좌측 하단" : "우측 상단"}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>

                              {/* Canvas Compiler Component */}
                              <StickerCanvasPreview
                                label={item.label}
                                stickerUrl={item.imageUrl}
                                sourceUrl={result.url}
                                config={itemConfig}
                              />
                            </div>
                          )}
                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          )}
        </section>

      </main>

      {/* Neubrutalist Footer */}
      <footer className="bg-white border-t-4 border-[#2D3142] py-6 px-6 mt-12 text-center text-xs text-[#2D3142] font-black">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <p>© 2026 News Sticker Creator. All rights reserved.</p>
          <div className="flex gap-4">
            <span className="text-[#FF4F81]">3D Comic Sticker Vibe Engine</span>
            <span className="text-[#2D3142]">|</span>
            <span className="text-[#6B5AED]">Built with Antigravity AI Studio</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
