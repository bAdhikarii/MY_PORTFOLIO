export type Lang = "zh" | "en";

/** Thin-line icon paths (the visual language of the original garden). */
export const ICON_PATHS: Record<string, string> = {
  sky: "M3 14h18M5.5 17.5h13M9 21h6M7 14a5 5 0 1 1 10 0M12 3v2M4.3 6.3l1.4 1.4M19.7 6.3l-1.4 1.4",
  quiet: "M3 10v4m4.5-7v10m4.5-13v16m4.5-13v10m4.5-7v4M3 21 21 3",
  sound: "M3 10v4m4.5-7v10m4.5-13v16m4.5-13v10m4.5-7v4",
  full: "M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5",
  exit: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
  reset: "M4 5v5h5M4.5 10a8 8 0 1 1 1 7",
  auto: "M6 6a8 8 0 1 1-2 8M3.5 3.5v5h5M12 7v5l3 2",
  clear:
    "M12 2v2M5 5l1.5 1.5M2 12h2m1 7 1.5-1.5M12 22v-2m7-1-1.5-1.5M22 12h-2m-1-7-1.5 1.5M7.3 12a4.7 4.7 0 1 1 9.4 0 4.7 4.7 0 1 1-9.4 0",
  mist: "M3 7h12a2.5 2.5 0 1 0-2.5-2.5M5 11.6h14a2.1 2.1 0 1 0-2.1-2.1M2 16h13a2.4 2.4 0 1 1-2.4 2.4M6 20h3",
  drizzle: "M6 14a4 4 0 0 1-.2-8 6.2 6.2 0 0 1 11.8 1.6A3.3 3.3 0 0 1 18 14M9 13l-1 2m6 1-1 2m-4 1-1 2",
  rain: "M6 14a4 4 0 0 1-.2-8 6.2 6.2 0 0 1 11.8 1.6A3.3 3.3 0 0 1 18 14M10 12l-4 8m8-8-4 8m8-4-2 4",
  flurry: "M6 14a4 4 0 0 1-.2-8 6.2 6.2 0 0 1 11.8 1.6A3.3 3.3 0 0 1 18 14M12 14v7m-3-5.3 6 3.6m-6 0 6-3.6",
  snow: "M12 2v20M3.34 7l17.32 10m-17.32 0L20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3.6 10.6l4.1-1.1-1.1-4.1m10.8 13.2-1.1-4.1 4.1-1.1m-16.8 0 4.1 1.1-1.1 4.1M17.4 5.4l-1.1 4.1 4.1 1.1",
  close: "M6 6l12 12M6 18 18 6",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3",
};

export interface Strings {
  docTitle: string;
  canvasLabel: string;
  notice: string;
  authorAria: string;
  wallpaperLabel: string;
  wallpaperHtml: string;
  windowsSoon: string;
  timeTitle: string;
  seasonTitle: string;
  weatherTitle: string;
  qualityTitle: string;
  times: Record<"local" | "dawn" | "noon" | "dusk" | "night", string>;
  seasons: string[];
  weather: Record<"auto" | "clear" | "mist" | "drizzle" | "rain", string>;
  winterWeather: { drizzle: string; rain: string };
  quality: Record<"standard" | "high" | "ultra", string>;
  volume: string;
  notes: string;
  soundOn: string;
  soundOff: string;
  settings: string;
  reset: string;
  fullscreen: string;
  exitFullscreen: string;
  close: string;
}

const ZH: Strings = {
  docTitle: "浮生一隅",
  canvasLabel: "两座可以游赏的湖心庭园与湖畔人家",
  notice: "请在支持 WebGL 2 的浏览器中开启硬件加速。",
  authorAria: "歸藏 · X",
  wallpaperLabel: "下载为桌面壁纸",
  wallpaperHtml: "下载为桌面壁纸",
  windowsSoon: "Windows · 即将上线",
  timeTitle: "时间",
  seasonTitle: "季节",
  weatherTitle: "天气",
  qualityTitle: "画质",
  times: { local: "同步", dawn: "清晨", noon: "正午", dusk: "黄昏", night: "夜晚" },
  seasons: ["春", "夏", "秋", "冬"],
  weather: { auto: "自动", clear: "晴", mist: "雾", drizzle: "小雨", rain: "大雨" },
  winterWeather: { drizzle: "小雪", rain: "大雪" },
  quality: { standard: "标准", high: "高清", ultra: "极致" },
  volume: "音量",
  notes: "琴音",
  soundOn: "静音",
  soundOff: "开启声音",
  settings: "庭园设置",
  reset: "回到初始视角",
  fullscreen: "全屏",
  exitFullscreen: "退出全屏",
  close: "关闭",
};

const EN: Strings = {
  docTitle: "Isle of Reverie",
  canvasLabel: "Two interactive garden islands and a lakeside house",
  notice: "To visit the garden, enable hardware acceleration in a WebGL 2 browser.",
  authorAria: "歸藏 · X",
  wallpaperLabel: "Download as desktop wallpaper",
  wallpaperHtml: 'Download<span class="wide"> as desktop</span> wallpaper',
  windowsSoon: "Windows · Coming soon",
  timeTitle: "Time",
  seasonTitle: "Season",
  weatherTitle: "Weather",
  qualityTitle: "Quality",
  times: { local: "Local", dawn: "Dawn", noon: "Noon", dusk: "Dusk", night: "Night" },
  seasons: ["Spring", "Summer", "Autumn", "Winter"],
  weather: { auto: "Auto", clear: "Clear", mist: "Mist", drizzle: "Drizzle", rain: "Rain" },
  winterWeather: { drizzle: "Flurry", rain: "Snow" },
  quality: { standard: "Standard", high: "High", ultra: "Ultra" },
  volume: "Volume",
  notes: "Strings",
  soundOn: "Mute",
  soundOff: "Enable sound",
  settings: "Garden settings",
  reset: "Reset view",
  fullscreen: "Full screen",
  exitFullscreen: "Exit full screen",
  close: "Close",
};

export const STRINGS: Record<Lang, Strings> = { zh: ZH, en: EN };
