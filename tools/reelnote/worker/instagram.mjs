const shortcode = /^[A-Za-z0-9_-]{3,45}$/;

function instagramContexts(html) {
  return [...html.matchAll(/"contextJSON"\s*:\s*("(?:\\.|[^"\\])*")/g)].flatMap(match=>{
    try { return [JSON.parse(JSON.parse(match[1]))]; } catch { return []; }
  });
}
function instagramDate(value) {
  return Number.isFinite(value) && value>0 && value<4102444800 ? new Date(value*1000+8*3600000).toISOString().slice(0,10) : "";
}
function instagramTitle(caption) {
  return typeof caption==="string" ? Array.from(caption.split(/\r?\n/).map(line=>line.trim()).find(Boolean) || "").slice(0,95).join("") : "";
}

export function parseEmbed(html,code) {
  for (const context of instagramContexts(html)) {
    if (context.context?.copyright_blocked) return null;
    const media = context.gql_data?.shortcode_media;
    if (media?.shortcode !== code || !media.is_video || media.is_downloadable === false || !safeMediaUrl(media.video_url)) continue;
    const handle = (media.owner?.username || "").toLowerCase();
    const caption = media.edge_media_to_caption?.edges?.[0]?.node?.text || "";
    return {
      mediaUrl:media.video_url,
      creator:/^[a-z0-9._]{1,30}$/.test(handle) ? "@"+handle : "",
      title:instagramTitle(caption),
      duration:Number.isFinite(media.video_duration) ? media.video_duration : 0,
      published:instagramDate(media.taken_at_timestamp),
      metrics:publicReelMetrics(media)
    };
  }
  return null;
}
function publicReelMetrics(media) {
  const count = value=>Number.isSafeInteger(value) && value>=0 ? value : null;
  return {
    views:media.like_and_view_counts_disabled ? null : count(media.play_count ?? media.video_view_count ?? media.view_count),
    saves:count(media.save_count ?? media.saved_count),
    likes:media.like_and_view_counts_disabled ? null : count(media.like_count ?? media.edge_liked_by?.count),
    comments:count(media.comment_count ?? media.edge_media_to_comment?.count)
  };
}
function reelCandidate(media,handle) {
  const code = media.code ?? media.shortcode;
  if (typeof code!=="string" || !shortcode.test(code)) return null;
  return {code,url:"https://www.instagram.com/reel/"+code+"/",creator:"@"+handle,
    title:instagramTitle(media.caption?.text ?? media.edge_media_to_caption?.edges?.[0]?.node?.text),
    originalDate:instagramDate(media.taken_at_timestamp ?? media.taken_at),...publicReelMetrics(media)};
}
function collectProfileClips(value,handle,result) {
  if (!value || typeof value!=="object") return;
  const user = value.xig_user_by_username;
  if (user?.pk && !user.is_private && (!user.username || user.username.toLowerCase()===handle)) {
    for (const edge of user.polaris_clips_connection?.edges ?? []) {
      const node = edge?.node;
      if (node?.product_type!=="clips" || String(node.user?.pk)!==String(user.pk)) continue;
      const reel = reelCandidate(node,handle);
      if (reel) result.push(reel);
    }
  }
  for (const child of Object.values(value)) collectProfileClips(child,handle,result);
}
function collectTopicClips(value,result) {
  if (!value || typeof value!=="object") return;
  const listing = value.xig_logged_out_popular_search_media_info;
  for (const edge of listing?.edges ?? []) {
    const node = edge?.node;
    const handle = node?.user?.username?.toLowerCase();
    if (!handle || !/^[a-z0-9._]{1,30}$/.test(handle) || !node.video_versions?.length) continue;
    const reel = reelCandidate(node,handle);
    if (reel) result.push(reel);
  }
  for (const child of Object.values(value)) collectTopicClips(child,result);
}
export function parsePublicTopicReels(html) {
  const result = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    if (!match[1].includes("xig_logged_out_popular_search_media_info")) continue;
    try { collectTopicClips(JSON.parse(match[1]),result); } catch {}
  }
  return result;
}
export async function publicTopicReels(query) {
  const tag = query.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}_]/gu,"");
  if (!tag || tag.length>60) return [];
  const url = "https://www.instagram.com/explore/tags/"+encodeURIComponent(tag)+"/";
  const response = await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(8000),
    headers:{Accept:"text/html","Accept-Language":"en-US,en;q=0.8"}});
  if (!response.ok || !response.headers.get("content-type")?.startsWith("text/html")) return [];
  return parsePublicTopicReels((await response.text()).slice(0,2500000));
}
export function parsePublicCreatorReels(html,handle) {
  const result = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    if (!match[1].includes("polaris_clips_connection")) continue;
    try { collectProfileClips(JSON.parse(match[1]),handle,result); } catch {}
  }
  for (const item of instagramContexts(html)) {
    const profile = item.context;
    if (profile?.username?.toLowerCase()!==handle || !profile.owner_id) continue;
    for (const entry of profile.graphql_media ?? []) {
      const media = entry?.shortcode_media;
      if (!media?.is_video || media.owner?.is_private || String(media.owner?.id)!==String(profile.owner_id)) continue;
      const reel = reelCandidate(media,handle);
      if (reel) result.push(reel);
    }
  }
  return result;
}
export async function publicCreatorReels(handle) {
  if (!/^[a-z0-9._]{1,30}$/.test(handle)) return [];
  const profile = "https://www.instagram.com/"+handle+"/";
  const pages = await Promise.allSettled(["reels/","embed/"].map(async path=>{
    const response = await fetch(profile+path,{redirect:"manual",signal:AbortSignal.timeout(10000),
      headers:{Accept:"text/html,application/xhtml+xml","Accept-Language":"en-US,en;q=0.8"}});
    if (!response.ok || !response.headers.get("content-type")?.startsWith("text/html")) return [];
    return parsePublicCreatorReels((await response.text()).slice(0,2500000),handle);
  }));
  return pages.flatMap(page=>page.status==="fulfilled" ? page.value : []);
}
function safeMediaUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname) &&
      !url.username && !url.password && !url.port;
  } catch { return false; }
}
export async function publicReelDetails(code,type="reel",signal=AbortSignal.timeout(12000)) {
  if (!shortcode.test(code)) return null;
  const apiType = type === "p" ? "p" : "reel";
  const endpoint = "https://www.instagram.com/"+apiType+"/"+code+"/embed/";
  let embed = await fetch(endpoint,{
    redirect:"manual",
    signal,
    headers:{Accept:"text/html,application/xhtml+xml","Accept-Language":"en-US,en;q=0.8"}
  });
  if (apiType === "reel" && embed.status === 404) {
    embed = await fetch("https://www.instagram.com/p/"+code+"/embed/",{redirect:"manual",signal,headers:{Accept:"text/html"}});
  }
  if (!embed.ok || !embed.headers.get("content-type")?.startsWith("text/html")) return null;
  return parseEmbed(await embed.text(),code);
}
export async function instagramVideo(code,type="reel") {
  const data = await publicReelDetails(code,type);
  if (!data) return null;
  const signal = AbortSignal.timeout(45000);
  let download = await fetch(data.mediaUrl,{redirect:"manual",signal,headers:{Accept:"video/mp4,video/*;q=0.9"}});
  if (download.status >= 300 && download.status < 400) {
    const location = download.headers.get("location");
    if (!safeMediaUrl(location)) return null;
    download = await fetch(location,{redirect:"manual",signal});
  }
  if (!download.ok || !download.body || !/^video\//.test(download.headers.get("content-type") || "")) return null;
  const disposition = {
    "Content-Type":download.headers.get("content-type"),
    "Content-Disposition":'attachment; filename="IG-'+code+'.mp4"',
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff",
    "X-IG-Metrics":encodeURIComponent(JSON.stringify(data.metrics)),
    "X-IG-Title":encodeURIComponent(data.title),
    "X-IG-Creator":data.creator,
    "X-IG-Duration":String(data.duration),
    "X-IG-Published":data.published
  };
  const length = Number(download.headers.get("content-length"));
  if (length > 100 * 1024 * 1024) {
    await download.body.cancel();
    return null;
  }
  if (length > 0) disposition["Content-Length"] = String(length);
  let seen = 0;
  const bounded = new TransformStream({transform(chunk,controller) {
    seen += chunk.byteLength;
    if (seen > 100*1024*1024) throw new Error("Instagram video exceeds the download size limit");
    controller.enqueue(chunk);
  }});
  return new Response(download.body.pipeThrough(bounded),{headers:disposition});
}
