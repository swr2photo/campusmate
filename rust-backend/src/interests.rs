//! Interest card search: iTunes (songs and artists, plus movies without a
//! TMDB key), Jikan (anime), TMDB (movies), TheSportsDB (teams) and
//! (games, from the App Store and Steam). Every provider is normalized to the same interest card shape:
//! `{ id, category, title, subtitle, imageUrl, previewUrl }`.
use std::{
    collections::{HashMap, HashSet},
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};

use axum::http::HeaderMap;
use futures_util::future::{join, join_all};
use serde_json::{json, Value};

use crate::{error::ApiError, AppState};

const CATEGORIES: &[&str] = &["music", "artist", "anime", "movie", "game", "sports"];
const LIMIT: usize = 12;
const CACHE_TTL: Duration = Duration::from_secs(600);
const CACHE_MAX_ENTRIES: usize = 256;

const MUSIC_PRESETS: &[&str] = &[
    "Taylor Swift", "BLACKPINK", "Billkin", "Bodyslam", "Three Man Down", "Coldplay", "Bruno Mars", "Ed Sheeran",
];
const MOVIE_PRESETS: &[&str] = &["Interstellar", "Your Name", "Inception", "Parasite", "Spider-Man: No Way Home"];
struct SportsPreset {
    id: &'static str,
    title: &'static str,
    league: &'static str,
    logo: &'static str,
    aliases: &'static [&'static str],
}

const SPORTS_PRESETS: &[SportsPreset] = &[
    SportsPreset { id: "liverpool", title: "Liverpool", league: "Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/364.png", aliases: &["ลิเวอร์พูล", "หงส์แดง"] },
    SportsPreset { id: "manchester-united", title: "Manchester United", league: "Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/360.png", aliases: &["แมนยู", "แมนเชสเตอร์ ยูไนเต็ด", "man utd"] },
    SportsPreset { id: "arsenal", title: "Arsenal", league: "Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/359.png", aliases: &["อาร์เซนอล", "ปืนใหญ่"] },
    SportsPreset { id: "manchester-city", title: "Manchester City", league: "Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/382.png", aliases: &["แมนซิตี้", "แมนเชสเตอร์ ซิตี้", "man city"] },
    SportsPreset { id: "chelsea", title: "Chelsea", league: "Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/363.png", aliases: &["เชลซี"] },
    SportsPreset { id: "tottenham", title: "Tottenham Hotspur", league: "Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/367.png", aliases: &["ท็อตแนม", "สเปอร์ส"] },
    SportsPreset { id: "real-madrid", title: "Real Madrid", league: "LALIGA", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/86.png", aliases: &["เรอัล มาดริด", "เรอัลมาดริด"] },
    SportsPreset { id: "barcelona", title: "Barcelona", league: "LALIGA", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/83.png", aliases: &["บาร์เซโลนา", "บาร์ซา"] },
    SportsPreset { id: "bayern-munich", title: "Bayern Munich", league: "Bundesliga", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/132.png", aliases: &["บาเยิร์น", "บาเยิร์น มิวนิก"] },
    SportsPreset { id: "juventus", title: "Juventus", league: "Serie A", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/111.png", aliases: &["ยูเวนตุส", "ยูเว"] },
    SportsPreset { id: "psg", title: "Paris Saint-Germain", league: "Ligue 1", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/160.png", aliases: &["ปารีส แซ็ง-แชร์กแมง", "ปารีส", "psg"] },
    SportsPreset { id: "lakers", title: "Los Angeles Lakers", league: "NBA", logo: "https://a.espncdn.com/i/teamlogos/nba/500/lal.png", aliases: &["เลเกอร์ส", "เลกเกอร์ส", "lakers"] },
    SportsPreset { id: "warriors", title: "Golden State Warriors", league: "NBA", logo: "https://a.espncdn.com/i/teamlogos/nba/500/gs.png", aliases: &["วอร์ริเออร์ส", "warriors"] },
    SportsPreset { id: "buriram-united", title: "Buriram United", league: "Thai Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/7138.png", aliases: &["บุรีรัมย์", "บุรีรัมย์ ยูไนเต็ด"] },
    SportsPreset { id: "port-fc", title: "Port FC", league: "Thai Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/17757.png", aliases: &["การท่าเรือ", "ท่าเรือ"] },
    SportsPreset { id: "muangthong-united", title: "Muangthong United", league: "Thai Premier League", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/15106.png", aliases: &["เมืองทอง", "เมืองทอง ยูไนเต็ด"] },
    SportsPreset { id: "thailand", title: "Thailand", league: "ทีมชาติ", logo: "https://a.espncdn.com/i/teamlogos/countries/500/tha.png", aliases: &["ทีมชาติไทย", "ช้างศึก", "ไทย"] },
];
const ESPN_SEARCH: &str = "https://site.web.api.espn.com/apis/search/v2";

const GAME_PRESETS: &[&str] = &[
    "Arena of Valor", "Valorant", "Genshin Impact", "PUBG", "Roblox", "Minecraft", "EA Sports FC",
    "Honkai: Star Rail", "Free Fire", "Dota 2", "League of Legends",
];

fn http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(6))
            .redirect(reqwest::redirect::Policy::limited(2))
            .user_agent("CampusMate-Backend/1.0 (https://getcampusmate.app)")
            .build()
            .expect("http client")
    })
}

fn key_env(name: &str) -> Option<String> {
    std::env::var(name).ok().map(|value| value.trim().to_owned()).filter(|value| !value.is_empty())
}

fn api_url(base: &str, params: &[(&str, &str)]) -> Result<reqwest::Url, ApiError> {
    reqwest::Url::parse_with_params(base, params).map_err(|_| ApiError::invalid("คำค้นหาไม่ถูกต้อง"))
}

async fn get_json(url: reqwest::Url) -> Result<Value, ApiError> {
    let res = http()
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| ApiError::unavailable("เชื่อมต่อบริการค้นหาความสนใจไม่สำเร็จ"))?;
    if !res.status().is_success() {
        return Err(ApiError::unavailable("บริการค้นหาความสนใจขัดข้องชั่วคราว"));
    }
    res.json()
        .await
        .map_err(|_| ApiError::unavailable("รูปแบบข้อมูลบริการค้นหาความสนใจไม่ถูกต้อง"))
}

async fn post_json(url: &str, body: &Value) -> Result<Value, ApiError> {
    let res = http()
        .post(url)
        .header("Accept", "application/json")
        .json(body)
        .send()
        .await
        .map_err(|_| ApiError::unavailable("เชื่อมต่อบริการค้นหาความสนใจไม่สำเร็จ"))?;
    if !res.status().is_success() {
        return Err(ApiError::unavailable("บริการค้นหาความสนใจขัดข้องชั่วคราว"));
    }
    res.json()
        .await
        .map_err(|_| ApiError::unavailable("รูปแบบข้อมูลบริการค้นหาความสนใจไม่ถูกต้อง"))
}
fn str_field(value: &Value, key: &str) -> Option<String> {
    value.get(key)?.as_str().map(str::trim).filter(|text| !text.is_empty()).map(str::to_owned)
}

fn id_of(value: &Value) -> Option<String> {
    match value {
        Value::String(text) if !text.trim().is_empty() => Some(text.trim().to_owned()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

fn year_of(date: &str) -> String {
    date.chars().take(4).collect()
}

fn item(
    category: &str,
    id: &str,
    title: &str,
    subtitle: &str,
    image: Option<String>,
    preview: Option<String>,
) -> Value {
    json!({
        "id": format!("{category}:{id}"),
        "category": category,
        "title": title,
        "subtitle": subtitle,
        "imageUrl": image,
        "previewUrl": preview,
    })
}

type CacheMap = HashMap<String, (Instant, Vec<Value>)>;

fn cache() -> &'static Mutex<CacheMap> {
    static CACHE: OnceLock<Mutex<CacheMap>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cached(key: &str) -> Option<Vec<Value>> {
    let map = cache().lock().ok()?;
    map.get(key)
        .filter(|(stored_at, _)| stored_at.elapsed() < CACHE_TTL)
        .map(|(_, items)| items.clone())
}

fn remember(key: String, items: &[Value]) {
    if let Ok(mut map) = cache().lock() {
        let now = Instant::now();
        if map.len() >= CACHE_MAX_ENTRIES {
            map.retain(|_, (cached_at, _)| now.duration_since(*cached_at) < CACHE_TTL);
        }
        while map.len() >= CACHE_MAX_ENTRIES {
            let oldest_key = map
                .iter()
                .min_by_key(|(_, (cached_at, _))| *cached_at)
                .map(|(k, _)| k.clone());
            match oldest_key {
                Some(k) => {
                    map.remove(&k);
                }
                None => break,
            }
        }
        map.insert(key, (now, items.to_vec()));
    }
}

pub async fn search(state: &AppState, headers: &HeaderMap, data: Value) -> Result<Value, ApiError> {
    let user = crate::auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "interests-search", &user.uid, 40).await?;
    let category = data["category"].as_str().unwrap_or_default().trim();
    if !CATEGORIES.contains(&category) {
        return Err(ApiError::invalid("หมวดความสนใจไม่ถูกต้อง"));
    }
    let query: String = data["q"].as_str().unwrap_or_default().trim().chars().take(80).collect();
    let key = format!("{category}|{}", query.to_lowercase());
    if let Some(items) = cached(&key) {
        return Ok(json!({ "items": items }));
    }
    let items = match category {
        "music" => music_search(&query, false).await?,
        "artist" => music_search(&query, true).await?,
        "anime" => anime_search(&query).await?,
        "movie" => movie_search(&query).await?,
        "game" => game_search(&query).await?,
        _ => sports_search(&query).await?,
    };
    remember(key, &items);
    Ok(json!({ "items": items }))
}

async fn itunes_search(term: &str, entity: &str, limit: &str) -> Result<Vec<Value>, ApiError> {
    let media = if entity == "movie" { "movie" } else { "music" };
    let body = get_json(api_url(
        "https://itunes.apple.com/search",
        &[("term", term), ("country", "TH"), ("media", media), ("entity", entity), ("limit", limit)],
    )?)
    .await?;
    Ok(body["results"].as_array().cloned().unwrap_or_default())
}

fn hires_artwork(value: &Value) -> Option<String> {
    str_field(value, "artworkUrl100").map(|url| url.replace("100x100bb", "600x600bb"))
}

fn music_items(artists: bool, results: &[Value]) -> Vec<Value> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for track in results {
        let (id_field, name_field) = if artists { ("artistId", "artistName") } else { ("trackId", "trackName") };
        let (Some(id), Some(name)) = (id_of(&track[id_field]), str_field(track, name_field)) else {
            continue;
        };
        if !seen.insert(id.clone()) {
            continue;
        }
        if artists {
            let genre = str_field(track, "primaryGenreName").unwrap_or_default();
            out.push(item("artist", &id, &name, &genre, hires_artwork(track), None));
        } else {
            let artist = str_field(track, "artistName").unwrap_or_default();
            out.push(item("music", &id, &name, &artist, hires_artwork(track), str_field(track, "previewUrl")));
        }
        if out.len() == LIMIT {
            break;
        }
    }
    out
}

async fn music_search(query: &str, artists: bool) -> Result<Vec<Value>, ApiError> {
    let results = if query.is_empty() {
        let bodies = join_all(MUSIC_PRESETS.iter().map(|artist| itunes_search(artist, "song", "2"))).await;
        bodies.into_iter().filter_map(Result::ok).flatten().collect()
    } else {
        itunes_search(query, "song", "25").await?
    };
    Ok(music_items(artists, &results))
}

fn anime_items(body: &Value) -> Vec<Value> {
    body["data"]["Page"]["media"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|anime| {
            let id = id_of(&anime["id"])?;
            let title = str_field(&anime["title"], "english").or_else(|| str_field(&anime["title"], "romaji"))?;
            let year = anime["startDate"]["year"].as_u64().map(|year| year.to_string()).unwrap_or_else(|| "อนิเมะ".to_owned());
            let image = str_field(&anime["coverImage"], "large");
            Some(item("anime", &id, &title, &year, image, None))
        })
        .take(LIMIT)
        .collect()
}

const ANILIST_GRAPHQL: &str = "https://graphql.anilist.co";
const ANILIST_SEARCH: &str = "query($search: String, $perPage: Int) { Page(perPage: $perPage) { media(search: $search, type: ANIME, sort: [POPULARITY_DESC], isAdult: false) { id title { english romaji } startDate { year } coverImage { large } } } }";

async fn anime_search(query: &str) -> Result<Vec<Value>, ApiError> {
    let search = if query.is_empty() { Value::Null } else { json!(query) };
    let body = post_json(ANILIST_GRAPHQL, &json!({"query": ANILIST_SEARCH, "variables": {"search": search, "perPage": LIMIT}})).await?;
    Ok(anime_items(&body))
}

fn movie_items(results: &[Value]) -> Vec<Value> {
    let mut seen = HashSet::new();
    results
        .iter()
        .filter_map(|movie| {
            let id = id_of(&movie["trackId"])?;
            let title = str_field(movie, "trackName")?;
            if !seen.insert(id.clone()) {
                return None;
            }
            let year = year_of(movie["releaseDate"].as_str().unwrap_or_default());
            Some(item("movie", &id, &title, &year, hires_artwork(movie), None))
        })
        .take(LIMIT)
        .collect()
}

fn tmdb_items(body: &Value) -> Vec<Value> {
    body["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|movie| {
            let id = id_of(&movie["id"])?;
            let title = str_field(movie, "title")?;
            let year = year_of(movie["release_date"].as_str().unwrap_or_default());
            let image = str_field(movie, "poster_path").map(|path| format!("https://image.tmdb.org/t/p/w500{path}"));
            Some(item("movie", &id, &title, &year, image, None))
        })
        .take(LIMIT)
        .collect()
}

async fn movie_search(query: &str) -> Result<Vec<Value>, ApiError> {
    if let Some(key) = key_env("TMDB_API_KEY") {
        let body = if query.is_empty() {
            get_json(api_url(
                "https://api.themoviedb.org/3/trending/movie/week",
                &[("api_key", &key), ("language", "th-TH")],
            )?)
            .await?
        } else {
            get_json(api_url(
                "https://api.themoviedb.org/3/search/movie",
                &[("api_key", &key), ("language", "th-TH"), ("include_adult", "false"), ("query", query)],
            )?)
            .await?
        };
        return Ok(tmdb_items(&body));
    }
    if query.is_empty() {
        let bodies = join_all(MOVIE_PRESETS.iter().map(|title| itunes_search(title, "movie", "1"))).await;
        let results: Vec<Value> = bodies.into_iter().filter_map(Result::ok).flatten().collect();
        return Ok(movie_items(&results));
    }
    Ok(movie_items(&itunes_search(query, "movie", "25").await?))
}

fn preset_sports_items(query: &str) -> Vec<Value> {
    let needle = query.to_lowercase();
    SPORTS_PRESETS
        .iter()
        .filter(|team| {
            needle.is_empty()
                || team.title.to_lowercase().contains(&needle)
                || team.aliases.iter().any(|alias| alias.to_lowercase().contains(&needle))
        })
        .map(|team| item("sports", team.id, team.title, team.league, Some(team.logo.to_owned()), None))
        .collect()
}

fn espn_team_items(body: &Value) -> Vec<Value> {
    body["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|section| section["type"].as_str() == Some("team"))
        .flat_map(|section| section["contents"].as_array().cloned().unwrap_or_default())
        .filter_map(|team| {
            let id = str_field(&team, "id")?;
            let title = str_field(&team, "displayName")?;
            let subtitle = str_field(&team, "subtitle").unwrap_or_default();
            Some(item("sports", &id, &title, &subtitle, str_field(&team["image"], "default"), None))
        })
        .take(LIMIT)
        .collect()
}

async fn sports_search(query: &str) -> Result<Vec<Value>, ApiError> {
    let presets = preset_sports_items(query);
    if !presets.is_empty() || query.is_empty() {
        return Ok(presets);
    }
    let body = get_json(api_url(ESPN_SEARCH, &[("query", query), ("limit", "15")])?).await?;
    Ok(espn_team_items(&body))
}

const STEAM_STORE_SEARCH: &str = "https://store.steampowered.com/api/storesearch/";

async fn itunes_games(term: &str, limit: &str) -> Result<Vec<Value>, ApiError> {
    let body = get_json(api_url(
        "https://itunes.apple.com/search",
        &[("term", term), ("country", "TH"), ("media", "software"), ("entity", "software"), ("limit", limit)],
    )?)
    .await?;
    Ok(body["results"].as_array().cloned().unwrap_or_default())
}

fn is_game(app: &Value) -> bool {
    app["primaryGenreName"].as_str() == Some("Games")
        || app["genres"].as_array().is_some_and(|genres| genres.iter().any(|genre| genre.as_str() == Some("Games")))
}

fn itunes_game_items(results: &[Value]) -> Vec<Value> {
    let mut seen = HashSet::new();
    results
        .iter()
        .filter(|app| is_game(app))
        .filter_map(|app| {
            let id = id_of(&app["trackId"])?;
            let title = str_field(app, "trackName")?;
            if !seen.insert(id.clone()) {
                return None;
            }
            let image = str_field(app, "artworkUrl512").or_else(|| str_field(app, "artworkUrl100"));
            let subtitle: String = str_field(app, "sellerName").unwrap_or_else(|| "เกม".to_owned()).chars().take(60).collect();
            Some(item("game", &id, &title, &subtitle, image, None))
        })
        .take(LIMIT)
        .collect()
}

fn steam_items(body: &Value) -> Vec<Value> {
    body["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|game| {
            let id = id_of(&game["id"])?;
            let title = str_field(game, "name")?;
            let image = format!("https://cdn.akamai.steamstatic.com/steam/apps/{id}/header.jpg");
            Some(item("game", &format!("steam-{id}"), &title, "Steam", Some(image), None))
        })
        .take(LIMIT)
        .collect()
}

/// Presets come from the App Store catalogue (matched by name, falling back to
/// a label-only card). A typed query merges App Store and Steam results.
async fn game_search(query: &str) -> Result<Vec<Value>, ApiError> {
    if query.is_empty() {
        let bodies = join_all(GAME_PRESETS.iter().map(|name| itunes_games(name, "5"))).await;
        let mut out = Vec::new();
        for (name, body) in GAME_PRESETS.iter().zip(bodies) {
            let needle = name.to_lowercase();
            let found = body.ok().and_then(|results| {
                itunes_game_items(&results)
                    .into_iter()
                    .find(|game| game["title"].as_str().is_some_and(|title| title.to_lowercase().contains(&needle)))
            });
            out.push(found.unwrap_or_else(|| item("game", name, name, "เกมยอดนิยม", None, None)));
        }
        return Ok(out);
    }
    let steam_url = api_url(STEAM_STORE_SEARCH, &[("term", query), ("l", "thai"), ("cc", "TH")])?;
    let (itunes, steam) = join(itunes_games(query, "25"), get_json(steam_url)).await;
    let parts = [
        itunes.map(|results| itunes_game_items(&results)),
        steam.map(|body| steam_items(&body)),
    ];
    let mut failures = 0;
    let mut out: Vec<Value> = Vec::new();
    for part in parts {
        match part {
            Ok(items) => out.extend(items),
            Err(_) => failures += 1,
        }
    }
    if failures == 2 {
        return Err(ApiError::unavailable("ค้นหาเกมไม่สำเร็จ ลองอีกครั้ง"));
    }
    let mut seen = HashSet::new();
    out.retain(|game| game["title"].as_str().is_some_and(|title| seen.insert(title.to_lowercase())));
    out.truncate(LIMIT);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn artists_are_grouped_with_high_resolution_artwork() {
        let results = vec![
            json!({"trackId": 1, "artistId": 10, "trackName": "A", "artistName": "Billkin",
                   "primaryGenreName": "T-Pop", "artworkUrl100": "https://img/100x100bb.jpg"}),
            json!({"trackId": 2, "artistId": 10, "trackName": "B", "artistName": "Billkin",
                   "primaryGenreName": "T-Pop", "artworkUrl100": "https://img/100x100bb.jpg"}),
        ];
        let items = music_items(true, &results);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["id"], "artist:10");
        assert_eq!(items[0]["title"], "Billkin");
        assert_eq!(items[0]["subtitle"], "T-Pop");
        assert_eq!(items[0]["imageUrl"], "https://img/600x600bb.jpg");
        assert!(items[0]["previewUrl"].is_null());
    }

    #[test]
    fn songs_keep_preview_and_skip_rows_without_a_name() {
        let results = vec![
            json!({"trackId": 3, "artistName": "Bodyslam", "trackName": "Dance", "previewUrl": "https://a/p.m4a"}),
            json!({"trackId": 4, "artistName": "Bodyslam"}),
        ];
        let items = music_items(false, &results);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["id"], "music:3");
        assert_eq!(items[0]["previewUrl"], "https://a/p.m4a");
    }

    #[test]
    fn anime_uses_english_title_and_year() {
        let body = json!({"data": {"Page": {"media": [
            {"id": 1, "title": {"english": "Attack on Titan", "romaji": "Shingeki"}, "startDate": {"year": 2013},
             "coverImage": {"large": "https://img/aot.jpg"}},
            {"id": 2, "title": {}, "coverImage": {}},
        ]}}});
        let items = anime_items(&body);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["title"], "Attack on Titan");
        assert_eq!(items[0]["subtitle"], "2013");
        assert_eq!(items[0]["imageUrl"], "https://img/aot.jpg");
    }

    #[test]
    fn app_store_keeps_only_games_with_artwork() {
        let results = vec![
            json!({"trackId": 1, "trackName": "Arena of Valor", "primaryGenreName": "Games", "sellerName": "Tencent", "artworkUrl512": "https://img/g.png"}),
            json!({"trackId": 2, "trackName": "Notes", "primaryGenreName": "Productivity"}),
            json!({"trackId": 1, "trackName": "Arena of Valor", "primaryGenreName": "Games"}),
        ];
        let items = itunes_game_items(&results);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["id"], "game:1");
        assert_eq!(items[0]["subtitle"], "Tencent");
        assert_eq!(items[0]["imageUrl"], "https://img/g.png");
    }

    #[test]
    fn steam_results_use_header_art_and_prefixed_ids() {
        let body = json!({"items": [{"id": 730, "name": "Counter-Strike 2"}, {"name": "no id"}]});
        let items = steam_items(&body);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["id"], "game:steam-730");
        assert_eq!(items[0]["imageUrl"], "https://cdn.akamai.steamstatic.com/steam/apps/730/header.jpg");
    }
    #[test]
    fn tmdb_builds_poster_urls() {
        let body = json!({"results": [{"id": 27205, "title": "Inception", "release_date": "2010-07-15", "poster_path": "/p.jpg"}]});
        let items = tmdb_items(&body);
        assert_eq!(items[0]["id"], "movie:27205");
        assert_eq!(items[0]["subtitle"], "2010");
        assert_eq!(items[0]["imageUrl"], "https://image.tmdb.org/t/p/w500/p.jpg");
    }

    #[test]
    fn sports_presets_match_thai_and_english_names() {
        let thai = preset_sports_items("แมนยู");
        assert_eq!(thai.len(), 1);
        assert_eq!(thai[0]["id"], "sports:manchester-united");
        assert_eq!(thai[0]["imageUrl"], "https://a.espncdn.com/i/teamlogos/soccer/500/360.png");
        assert_eq!(preset_sports_items("liverpool")[0]["subtitle"], "Premier League");
        assert_eq!(preset_sports_items("").len(), SPORTS_PRESETS.len());
    }

    #[test]
    fn espn_team_results_skip_players_and_keep_logos() {
        let body = json!({"results": [
            {"type": "player", "contents": [{"id": "p1", "displayName": "Player"}]},
            {"type": "team", "contents": [
                {"id": "a47f", "displayName": "Liverpool", "subtitle": "Premier League", "image": {"default": "https://img/lfc.png"}},
                {"id": "b", "subtitle": "no name"},
            ]},
        ]});
        let items = espn_team_items(&body);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["id"], "sports:a47f");
        assert_eq!(items[0]["title"], "Liverpool");
        assert_eq!(items[0]["imageUrl"], "https://img/lfc.png");
    }
}
