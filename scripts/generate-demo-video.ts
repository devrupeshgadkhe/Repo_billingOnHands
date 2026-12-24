import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SCRIPT_SCENES } from "../src/components/SaasDemoVideoModal.js";

const OUTPUT_DIR = path.join(process.cwd(), "public", "videos");
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

const finalMp4Path = path.join(OUTPUT_DIR, "billing-on-hand-saas-demo-hindi.mp4");

console.log("Generating professional SaaS Demo MP4 video with Hindi narration cards...");

// Generate individual scene video snippets using ffmpeg color filter + drawtext
const tempFiles: string[] = [];

SCRIPT_SCENES.forEach((scene, idx) => {
  const snippetPath = path.join(OUTPUT_DIR, `scene_${idx + 1}.mp4`);
  tempFiles.push(snippetPath);

  // Clean text for ffmpeg drawtext filter (escape special chars)
  const titleText = `Scene ${idx + 1}: ${scene.title.replace(/'/g, "")}`;
  const narrationText = `Narration: ${scene.narration.replace(/'/g, "")}`.match(/.{1,60}/g)?.join("\n") || scene.narration;

  const ffmpegArgs = [
    "-y",
    "-f", "lavfi",
    "-i", `color=c=0x0f172a:s=1280x720:r=30:d=${scene.duration}`,
    "-vf", `drawtext=text='${titleText}':fontcolor=white:fontsize=36:x=(w-text_w)/2:y=120,drawtext=text='${narrationText.replace(/\n/g, "   ")}':fontcolor=0x38bdf8:fontsize=24:x=(w-text_w)/2:y=280:line_spacing=10`,
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    snippetPath
  ];

  const res = spawnSync("ffmpeg", ffmpegArgs, { stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`Failed to generate scene ${idx + 1}`);
  }
});

// Create ffmpeg concat demuxer file list
const listPath = path.join(OUTPUT_DIR, "file_list.txt");
const listContent = tempFiles.map(f => `file '${path.basename(f)}'`).join("\n");
fs.writeFileSync(listPath, listContent, "utf8");

// Concatenate all scenes into final mp4
const concatArgs = [
  "-y",
  "-f", "concat",
  "-safe", "0",
  "-i", listPath,
  "-c", "copy",
  finalMp4Path
];

const concatRes = spawnSync("ffmpeg", concatArgs, { cwd: OUTPUT_DIR, stdio: "inherit" });
if (concatRes.status === 0) {
  console.log(`✅ Professional SaaS Demo MP4 successfully generated at: public/videos/billing-on-hand-saas-demo-hindi.mp4`);
} else {
  console.error("❌ Failed to concatenate video scenes");
}

// Clean up temporary scene files
try {
  tempFiles.forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
  if (fs.existsSync(listPath)) fs.unlinkSync(listPath);
} catch {}
