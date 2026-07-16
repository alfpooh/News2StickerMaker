import React, { useRef, useEffect, useState } from "react";
import QRCode from "qrcode";
import { StickerConfig } from "../types";
import { Copy, Download, Check, AlertCircle, Eye, EyeOff } from "lucide-react";

interface StickerCanvasPreviewProps {
  label: string;
  stickerUrl: string;
  sourceUrl: string | null;
  config: StickerConfig;
}

export default function StickerCanvasPreview({
  label,
  stickerUrl,
  sourceUrl,
  config,
}: StickerCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRendered, setIsRendered] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    setIsRendered(false);

    // 1. Determine canvas dimensions based on chosen theme
    const width = 600;
    const height = config.theme === "polaroid" ? 720 : 600;
    canvas.width = width;
    canvas.height = height;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // 2. Draw Theme Backgrounds
    if (config.theme === "polaroid") {
      // Polaroid Card Vibe
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);

      // Outer neubrutalist frame border
      ctx.strokeStyle = "#2D3142";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, width - 8, height - 8);

      // Inner photo box outline
      ctx.strokeStyle = "#2D3142";
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, width - 40, 480);
    } else if (config.theme === "comic-card") {
      // Retro Comic Vibe
      ctx.fillStyle = "#FFD166"; // Comic Yellow
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "#2D3142";
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, width - 10, height - 10);

      // Inner white panel
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(20, 20, width - 40, height - 40);
      ctx.strokeStyle = "#2D3142";
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, width - 40, height - 40);
    } else if (config.theme === "badge") {
      // Soft Round Badge Background
      ctx.fillStyle = "#F0F4FF"; // light background
      ctx.fillRect(0, 0, width, height);

      ctx.beginPath();
      ctx.arc(width / 2, height / 2, width / 2 - 25, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#2D3142"; // Dark border
      ctx.lineWidth = 8;
      ctx.stroke();
    } else {
      // "clean" - transparent or tiny shadow check
      // No background so it copies as a clean sticker PNG
    }

    // 3. Load and render main sticker image
    const stickerImg = new Image();
    stickerImg.crossOrigin = "anonymous";
    stickerImg.src = stickerUrl;

    stickerImg.onload = async () => {
      let sWidth = 440;
      let sHeight = 440;
      let sx = (width - sWidth) / 2;
      let sy = (height - sHeight) / 2;

      if (config.theme === "polaroid") {
        sWidth = 460;
        sHeight = 460;
        sx = (width - sWidth) / 2;
        sy = 30;
      } else if (config.theme === "comic-card") {
        sWidth = 400;
        sHeight = 400;
        sx = (width - sWidth) / 2;
        sy = 40;
      } else if (config.theme === "badge") {
        sWidth = 380;
        sHeight = 380;
        sx = (width - sWidth) / 2;
        sy = (height - sHeight) / 2 - 20;
      }

      // Automatically remove the solid background color (e.g. solid white/dark grey) from the sticker image
      // using an advanced border-start BFS flood-fill algorithm so we don't affect inside elements!
      let finalImgToDraw: HTMLImageElement | HTMLCanvasElement = stickerImg;
      try {
        const processedCanvas = document.createElement("canvas");
        const imgW = stickerImg.naturalWidth || stickerImg.width;
        const imgH = stickerImg.naturalHeight || stickerImg.height;
        processedCanvas.width = imgW;
        processedCanvas.height = imgH;
        const pCtx = processedCanvas.getContext("2d");
        if (pCtx) {
          pCtx.drawImage(stickerImg, 0, 0);
          const imgData = pCtx.getImageData(0, 0, imgW, imgH);
          const data = imgData.data;

          // Sample background color from top-left (0, 0)
          const rBg = data[0];
          const gBg = data[1];
          const bBg = data[2];

          // BFS queue and visited state
          const visited = new Uint8Array(imgW * imgH);
          const queue: number[] = [];
          const threshold = 65; // Tolerance to handle compressed JPEG/PNG artifacts smoothly

          const isBgColor = (idx: number) => {
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const dist = Math.sqrt(
              Math.pow(r - rBg, 2) +
              Math.pow(g - gBg, 2) +
              Math.pow(b - bBg, 2)
            );
            return dist < threshold;
          };

          // Seed border pixels
          for (let x = 0; x < imgW; x++) {
            const topIdx = x * 4;
            if (isBgColor(topIdx)) {
              queue.push(x, 0);
              visited[x] = 1;
            }
            const botIdx = ((imgH - 1) * imgW + x) * 4;
            if (isBgColor(botIdx)) {
              queue.push(x, imgH - 1);
              visited[(imgH - 1) * imgW + x] = 1;
            }
          }

          for (let y = 0; y < imgH; y++) {
            const leftIdx = (y * imgW) * 4;
            if (isBgColor(leftIdx) && !visited[y * imgW]) {
              queue.push(0, y);
              visited[y * imgW] = 1;
            }
            const rightIdx = (y * imgW + (imgW - 1)) * 4;
            if (isBgColor(rightIdx) && !visited[y * imgW + (imgW - 1)]) {
              queue.push(imgW - 1, y);
              visited[y * imgW + (imgW - 1)] = 1;
            }
          }

          // Run BFS to find and clear all contiguous background pixels starting from borders
          let head = 0;
          const dx = [0, 0, 1, -1];
          const dy = [1, -1, 0, 0];

          while (head < queue.length) {
            const cx = queue[head++];
            const cy = queue[head++];

            const idx = (cy * imgW + cx) * 4;
            data[idx + 3] = 0; // Transparent

            for (let i = 0; i < 4; i++) {
              const nx = cx + dx[i];
              const ny = cy + dy[i];

              if (nx >= 0 && nx < imgW && ny >= 0 && ny < imgH) {
                const nOffset = ny * imgW + nx;
                if (!visited[nOffset]) {
                  const nIdx = nOffset * 4;
                  if (isBgColor(nIdx)) {
                    visited[nOffset] = 1;
                    queue.push(nx, ny);
                  }
                }
              }
            }
          }

          pCtx.putImageData(imgData, 0, 0);
          finalImgToDraw = processedCanvas;
        }
      } catch (e) {
        console.error("Advanced background removal failed, fallback to original image:", e);
        finalImgToDraw = stickerImg;
      }

      ctx.drawImage(finalImgToDraw, sx, sy, sWidth, sHeight);

      // 4. Render QR Code if checked
      if (config.includeQr && sourceUrl) {
        try {
          const qrDataUrl = await QRCode.toDataURL(sourceUrl, {
            margin: 1,
            width: 110,
            color: {
              dark: "#0f172a", // Slate 900
              light: "#ffffff",
            },
          });

          const qrImg = new Image();
          qrImg.src = qrDataUrl;
          qrImg.onload = () => {
            let qx = width - 130;
            let qy = height - 130;

            if (config.qrPosition === "bottom-left") {
              qx = 20;
              qy = height - 130;
            } else if (config.qrPosition === "top-right") {
              qx = width - 130;
              qy = 20;
            }

            // QR white border
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(qx - 4, qy - 4, 118, 118);
            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth = 1;
            ctx.strokeRect(qx - 4, qy - 4, 118, 118);

            ctx.drawImage(qrImg, qx, qy, 110, 110);

            // Draw text label on top of QR code
            if (config.includeLabel) {
              drawLabel();
            } else {
              setIsRendered(true);
            }
          };
        } catch (qrErr) {
          console.error("QR Code rendering failed:", qrErr);
          if (config.includeLabel) drawLabel();
        }
      } else {
        if (config.includeLabel) {
          drawLabel();
        } else {
          setIsRendered(true);
        }
      }
    };

    stickerImg.onerror = () => {
      setError("스티커 이미지를 로드하지 못했습니다.");
    };

    // 5. Draw labels helper
    function drawLabel() {
      ctx.save();
      const textToDraw = config.customLabel || label;

      if (config.theme === "polaroid") {
        // Draw elegant caption below the image on the polaroid frame
        ctx.fillStyle = "#2D3142";
        ctx.font = "black 28px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(textToDraw, width / 2, 575);

        ctx.fillStyle = "#6B5AED";
        ctx.font = "bold italic 15px sans-serif";
        ctx.fillText("Source Verified News Sticker", width / 2, 615);
      } else if (config.theme === "comic-card") {
        // Bold Pop Art label block
        ctx.font = "bold 26px sans-serif";
        const textWidth = ctx.measureText(textToDraw).width;
        const boxW = textWidth + 40;
        const boxH = 50;
        const bx = (width - boxW) / 2;
        const by = height - 110;

        // Neubrutalist Offset shadow
        ctx.fillStyle = "#2D3142";
        ctx.fillRect(bx + 6, by + 6, boxW, boxH);

        // Pink Comic Box
        ctx.fillStyle = "#FF4F81"; // Vibrant pink
        ctx.fillRect(bx, by, boxW, boxH);
        ctx.strokeStyle = "#2D3142";
        ctx.lineWidth = 4;
        ctx.strokeRect(bx, by, boxW, boxH);

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(textToDraw, width / 2, by + boxH / 2);
      } else if (config.theme === "badge") {
        // Badge style ribbon or circle bottom caption
        ctx.font = "bold 24px sans-serif";
        const textWidth = ctx.measureText(textToDraw).width;
        const boxW = textWidth + 40;
        const boxH = 46;
        const bx = (width - boxW) / 2;
        const by = height - 90;

        // Offset shadow
        ctx.fillStyle = "#2D3142";
        ctx.beginPath();
        ctx.roundRect(bx + 4, by + 4, boxW, boxH, 12);
        ctx.fill();

        // Green Badge Box
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 12);
        ctx.fillStyle = "#06D6A0"; // Vibrant Green
        ctx.fill();
        ctx.strokeStyle = "#2D3142";
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(textToDraw, width / 2, by + boxH / 2);
      } else {
        // Clean Floating Sticker Pill
        ctx.font = "bold 24px sans-serif";
        const textWidth = ctx.measureText(textToDraw).width;
        const boxW = textWidth + 36;
        const boxH = 46;
        const bx = (width - boxW) / 2;
        const by = height - 80;

        // Neubrutalist Floating Box with shadow
        ctx.fillStyle = "#2D3142";
        ctx.beginPath();
        ctx.roundRect(bx + 4, by + 4, boxW, boxH, 23);
        ctx.fill();

        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 23);
        ctx.fillStyle = "#6B5AED"; // Vibrant purple
        ctx.fill();
        ctx.strokeStyle = "#2D3142";
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(textToDraw, width / 2, by + boxH / 2);
      }

      ctx.restore();
      setIsRendered(true);
    }
  }, [stickerUrl, sourceUrl, config, label]);

  // Copy composite canvas to clipboard
  const handleCopyToClipboard = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          setError("이미지 데이터를 가져올 수 없습니다.");
          return;
        }
        const item = new ClipboardItem({ "image/png": blob });
        await navigator.clipboard.write([item]);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }, "image/png");
    } catch (err: any) {
      console.error(err);
      setError("클립보드 복사에 실패했습니다. 브라우저 권한을 확인해주세요.");
      setTimeout(() => setError(null), 3000);
    }
  };

  // Download composite canvas
  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `news-sticker-${label.replace(/\s+/g, "-")}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      setError("다운로드 중 오류가 발생했습니다.");
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 bg-white p-5 rounded-[2rem] border-4 border-[#2D3142] shadow-[6px_6px_0px_0px_#2D3142] text-[#2D3142]">
      <div className={`relative group overflow-hidden rounded-2xl border-2 border-[#2D3142] p-2 max-w-full transition-all duration-300 ${
        config.theme === "clean" ? "bg-trans-grid" : "bg-[#FFF9E6]"
      }`}>
        {/* Aspect Ratio Canvas Container */}
        <canvas
          ref={canvasRef}
          className="w-full max-w-[340px] aspect-square md:aspect-auto rounded-lg object-contain transition-all duration-300"
          style={{
            maxHeight: config.theme === "polaroid" ? "408px" : "340px",
            height: "100%",
          }}
        />

        {!isRendered && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/90 rounded-lg">
            <span className="text-sm font-black text-[#2D3142] animate-pulse">
              스티커 렌더링 중...
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-xs font-black text-rose-700 bg-rose-50 px-3 py-1.5 rounded-lg border-2 border-[#2D3142]">
          <AlertCircle size={14} className="text-[#FF4F81]" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex gap-2 w-full max-w-[340px]">
        <button
          onClick={handleCopyToClipboard}
          disabled={!isRendered}
          className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-black text-sm transition-all duration-200 cursor-pointer ${
            copied
              ? "bg-[#06D6A0] text-white border-2 border-[#2D3142] shadow-[2px_2px_0px_0px_#2D3142] hover:translate-y-[1px] hover:shadow-none"
              : "bg-[#FFD166] text-[#2D3142] border-2 border-[#2D3142] shadow-[4px_4px_0px_0px_#2D3142] hover:translate-y-0.5 hover:shadow-[2px_2px_0px_0px_#2D3142] active:translate-y-1 active:shadow-none"
          }`}
          title="문서(노션, 파워포인트, 피그마 등)에 직접 붙여넣으세요!"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          <span>{copied ? "클립보드 복사 완료!" : "클립보드 복사"}</span>
        </button>

        <button
          onClick={handleDownload}
          disabled={!isRendered}
          className="flex items-center justify-center p-3 rounded-xl bg-white hover:bg-slate-50 border-2 border-[#2D3142] text-[#2D3142] font-black text-sm shadow-[4px_4px_0px_0px_#2D3142] hover:translate-y-0.5 hover:shadow-[2px_2px_0px_0px_#2D3142] active:translate-y-1 active:shadow-none transition-all duration-200 cursor-pointer"
          title="기기에 PNG 파일로 저장합니다."
        >
          <Download size={18} />
        </button>
      </div>

      <p className="text-[11px] text-[#2D3142]/80 text-center leading-relaxed font-bold">
        복사한 스티커는 <strong>노션, PPT, 블로그, 워드, 피그마</strong> 등에<br />
        바로 <strong>Ctrl + V (또는 Cmd + V)</strong>로 붙여넣어 사용할 수 있습니다.
      </p>
    </div>
  );
}
