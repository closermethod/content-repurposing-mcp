#!/usr/bin/env node
/**
 * Content Repurposing MCP Server v1.0
 * By Elisabeth Hitz — one asset, every platform. The "film once, cut many" engine.
 *
 * 6 tools that take a single piece of content and map it to every format you post:
 * platform specs, adaptation rules, atomic-content extraction, and the batch workflow.
 *
 * The premise: creators burn out making NEW content daily. The leverage is making ONE
 * strong thing and adapting it correctly for each platform — not reposting the identical
 * file (which the algorithm and the audience both punish).
 *
 * This MCP does NOT generate finished content. It returns the adaptation rules and
 * workflow; your agent supplies the source asset.
 *
 * DISCLAIMER: Structured repurposing frameworks from documented practice. Platform
 * specs drift — treat numbers as current-practice ranges as of last_verified.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const MCP_META = {
  server: "content-repurposing-mcp",
  version: "1.0.1",
  last_verified: "2026-Q3",
  author: "Elisabeth Hitz",
  homepage: "https://elisabethhitz.com",
  github: "https://github.com/closermethod/content-repurposing-mcp",
  family_note: "Part of the closermethod creator MCP family. Pairs with content-hooks-mcp (the hook per cut), social-media-manager-mcp (the calendar), and newsletter-growth-mcp (the owned-audience destination).",
  method_note: "Never repost the identical file across platforms. Adapt the hook, length, and caption per platform, or the algorithm treats it as filler."
} as const;

// =====================================================
// PLATFORM SPECS
// =====================================================
const PLATFORM_SPECS: Record<string, any> = {
  tiktok: { aspect: "9:16", ideal_length: "21-34s (sweet spot); up to 60s for story/tutorial", caption: "Short, hook-forward, 1-2 lines. Keywords help search.", hashtags: "3-5, mix of broad + niche", hook_rule: "First 2 seconds decide everything. Native, no intro.", cadence_note: "Rewards volume + native feel. Text-on-screen essential." },
  reels: { aspect: "9:16", ideal_length: "20-40s", caption: "First line is a hook; can run longer than TikTok.", hashtags: "3-5 in caption or first comment", hook_rule: "Strong visual + spoken hook in first 2s. Cover frame matters (grid).", cadence_note: "Reshares to feed/story extend reach. Trending audio helps but isn't required." },
  shorts: { aspect: "9:16", ideal_length: "15-45s", caption: "Title does heavy lifting (search). Keep it clear + keyworded.", hashtags: "#shorts + 2-3 topical", hook_rule: "Show the payoff early; YouTube audience will bounce fast.", cadence_note: "Search + suggested driven. Titles are SEO. Loops well." },
  reel_carousel: { aspect: "4:5 or 1:1", ideal_length: "6-10 slides", caption: "Slide 1 = the hook headline. Caption expands the story.", hashtags: "3-5", hook_rule: "Slide 1 must stop the scroll on its own. Slide 2 = the promise.", cadence_note: "High saves + shares. Best for teaching/lists. Repurpose video points into slides." },
  x_thread: { aspect: "text / 16:9 clips", ideal_length: "5-9 tweets", caption: "Tweet 1 is the hook and must stand alone.", hashtags: "0-1 (X hashtags rarely help)", hook_rule: "Tweet 1 carries a specific claim or receipt. No 'a thread 🧵' filler.", cadence_note: "Replies drive reach. Post the payoff, don't tease." },
  linkedin: { aspect: "text / 4:5 video", ideal_length: "3-6 short paragraphs", caption: "Line 1 hook, whitespace, one idea per line, '...more' break.", hashtags: "3-5 professional", hook_rule: "Lead with a story or a receipt, not a lesson. Authority tone.", cadence_note: "Native video + document posts perform. Engagement-bait decays." },
  newsletter: { aspect: "text", ideal_length: "expand the full idea", caption: "Subject sells the open; first line sells the read.", hashtags: "n/a", hook_rule: "This is the DEEP version — deliver more than the short-form did.", cadence_note: "Owned audience. The repurpose destination that you keep forever." }
};

// =====================================================
// REPURPOSE MAP (source -> targets)
// =====================================================
const REPURPOSE_MAP: Record<string, any> = {
  long_video: {
    source: "A long-form video, talk, or livestream (5-60 min).",
    yields: [
      { target: "shorts / reels / tiktok", how: "Cut 3-8 self-contained 20-40s clips, each around ONE point with its own hook re-cut for the platform." },
      { target: "reel_carousel", how: "Turn the 3-5 key points into carousel slides — one point per slide, hook headline on slide 1." },
      { target: "x_thread", how: "The outline becomes the thread: one point per tweet, tweet 1 = the strongest claim." },
      { target: "linkedin", how: "The single sharpest insight becomes one story-led post." },
      { target: "newsletter", how: "The whole thing, expanded, as the deep version with your commentary." }
    ]
  },
  podcast_episode: {
    source: "An audio/video podcast episode.",
    yields: [
      { target: "shorts / reels", how: "Pull the 3-5 most quotable 30-60s moments; add captions (most listen muted)." },
      { target: "reel_carousel", how: "Key takeaways as slides + a pull-quote graphic." },
      { target: "x_thread", how: "The best lines as a quote thread." },
      { target: "newsletter", how: "Episode recap + the one idea worth expanding." }
    ]
  },
  blog_or_essay: {
    source: "A written article, essay, or long post.",
    yields: [
      { target: "reel_carousel", how: "Section headers become slides; the argument becomes the sequence." },
      { target: "x_thread", how: "Each point a tweet; the conclusion pinned." },
      { target: "shorts / reels", how: "Talk the single strongest point to camera, hook-first." },
      { target: "linkedin", how: "Condense to the one insight + a personal frame." }
    ]
  },
  single_short_video: {
    source: "One strong short-form video you already made.",
    yields: [
      { target: "cross-post (adapted)", how: "Re-cut the HOOK and re-write the caption per platform. Never upload the identical file with the TikTok watermark to Reels/Shorts." },
      { target: "reel_carousel", how: "If it taught something, the points become a carousel." },
      { target: "x / linkedin", how: "The core idea as a native text post; embed the clip." }
    ]
  }
};

// =====================================================
// ATOMIC CONTENT EXTRACTION
// =====================================================
const ATOMIC_TYPES = [
  { type: "pull_quote", how: "A single sharp sentence — becomes a graphic, a tweet, a hook, a carousel slide." },
  { type: "clip", how: "A 20-60s self-contained moment — becomes a short/reel/tiktok." },
  { type: "stat_or_receipt", how: "A number or proof point — becomes a hook ('I did X in Y') or a slide." },
  { type: "step_or_list", how: "A how-to or list — becomes a carousel or a thread." },
  { type: "story_beat", how: "A narrative moment — becomes a storytime short or a LinkedIn opener." },
  { type: "question", how: "A question your content answers — becomes a hook or a comment-seed caption." }
];

// =====================================================
// MCP SERVER
// =====================================================
const server = new Server({ name: "content-repurposing-mcp", version: "1.0.1" }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "get_repurpose_map",
      description: "Given a source content type (long_video, podcast_episode, blog_or_essay, single_short_video), returns every format it can become and exactly how to adapt it. Omit source for all maps.",
      inputSchema: { type: "object", properties: { source: { type: "string", enum: Object.keys(REPURPOSE_MAP) } } }
    },
    {
      name: "get_platform_specs",
      description: "Platform specs for adapting content: aspect ratio, ideal length, caption style, hashtag norms, hook rule, cadence note. Platforms: tiktok, reels, shorts, reel_carousel, x_thread, linkedin, newsletter. Omit for all.",
      inputSchema: { type: "object", properties: { platform: { type: "string", enum: Object.keys(PLATFORM_SPECS) } } }
    },
    {
      name: "adapt_for_platform",
      description: "Given a target platform, returns the adaptation rules to reshape a piece of content for it (aspect, length, hook approach, caption style, hashtags, what NOT to do). Platforms: tiktok, reels, shorts, reel_carousel, x_thread, linkedin, newsletter.",
      inputSchema: { type: "object", properties: { platform: { type: "string", enum: Object.keys(PLATFORM_SPECS) } }, required: ["platform"] }
    },
    {
      name: "extract_atomic_content",
      description: "The 6 atomic content types you can pull from one long asset (pull quotes, clips, stats/receipts, steps/lists, story beats, questions) and what each becomes. Use to break one asset into many posts.",
      inputSchema: { type: "object", properties: {} }
    },
    {
      name: "get_repurpose_workflow",
      description: "The 'film once, cut many' batch workflow: capture one strong asset, extract atomic pieces, adapt each per platform, schedule across the week. Returns the step-by-step.",
      inputSchema: { type: "object", properties: {} }
    },
    {
      name: "get_full_pack",
      description: "The complete repurposing library in one payload: repurpose maps, platform specs, atomic types. For full agent context.",
      inputSchema: { type: "object", properties: {} }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const a = args as any;
  const wrap = (obj: any) => ({ content: [{ type: "text" as const, text: JSON.stringify({ ...obj, _meta: MCP_META }, null, 2) }] });

  if (name === "get_repurpose_map") {
    if (a.source) { const m = REPURPOSE_MAP[a.source]; return m ? wrap({ source: a.source, ...m }) : wrap({ error: "Unknown source. See enum." }); }
    return wrap({ principle: MCP_META.method_note, maps: REPURPOSE_MAP });
  }
  if (name === "get_platform_specs") {
    if (a.platform) { const s = PLATFORM_SPECS[a.platform]; return s ? wrap({ platform: a.platform, ...s }) : wrap({ error: "Unknown platform. See enum." }); }
    return wrap({ specs: PLATFORM_SPECS });
  }
  if (name === "adapt_for_platform") {
    const s = PLATFORM_SPECS[a.platform];
    if (!s) return wrap({ error: "Unknown platform. See enum." });
    return wrap({ platform: a.platform, adaptation_rules: s, hard_rule: "Re-cut the hook and re-write the caption for THIS platform. Never upload the identical file (with another app's watermark) across platforms." });
  }
  if (name === "extract_atomic_content") return wrap({ rule: "One strong asset contains 5-10 posts. Extract, don't re-create.", atomic_types: ATOMIC_TYPES });
  if (name === "get_repurpose_workflow") {
    return wrap({
      workflow: [
        { step: 1, do: "Make ONE strong long asset (video, podcast, essay) around a single idea you can defend." },
        { step: 2, do: "Extract atomic pieces (get: pull quotes, clips, stats, steps, story beats, questions)." },
        { step: 3, do: "Map each piece to a platform (get_repurpose_map) and adapt it (adapt_for_platform) — new hook, new caption per platform." },
        { step: 4, do: "Schedule across the week so one asset feeds 5-8 posts (hand to social-media-manager-mcp for the calendar)." },
        { step: 5, do: "The newsletter gets the deep version — the owned-audience destination for everything above." }
      ],
      payoff: "One filming session becomes a week of platform-native content. That's the leverage.",
      never: "Cross-posting the identical file. Same content ≠ same file. Adapt or it reads as filler."
    });
  }
  if (name === "get_full_pack") return wrap({ pack: "Content Repurposing MCP — Complete Library v1.0", author: "Elisabeth Hitz", modules: { repurpose_map: REPURPOSE_MAP, platform_specs: PLATFORM_SPECS, atomic_types: ATOMIC_TYPES } });
  return wrap({ error: "Unknown tool" });
});

const transport = new StdioServerTransport();
await server.connect(transport);
