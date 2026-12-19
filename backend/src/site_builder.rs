//! Versioned, declarative site documents. No executable markup or repository writes.
use crate::*;
use axum::extract::Path;
use sqlx::Row;
use std::collections::HashSet;
fn builder_limit(name: &str) -> usize {
    static LIMITS: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    LIMITS.get_or_init(|| {
        serde_json::from_str(include_str!("../../lib/builder-limits.json"))
            .expect("checked-in builder limits")
    })[name]
        .as_u64()
        .expect("positive builder limit") as usize
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WebsitePalace {
    layout: palaces::Layout,
    pages: std::collections::BTreeMap<Uuid, String>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Definition {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    page_palace: Option<WebsitePalace>,
    schema_version: u8,
    id: String,
    name: String,
    description: String,
    #[serde(default, skip_serializing_if = "Option::is_none", rename = "logoUrl")]
    logo_url: Option<String>,
    footer: String,
    theme: Theme,
    navigation: Vec<Nav>,
    pages: Vec<Page>,
    templates: Vec<Template>,
    collections: Vec<Collection>,
    #[serde(default)]
    snippets: Vec<Snippet>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ThemeSurface {
    #[serde(skip_serializing_if = "Option::is_none")]
    background: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    foreground: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_url: Option<String>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
pub(crate) struct Theme {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    surfaces: Option<std::collections::BTreeMap<String, ThemeSurface>>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        rename = "footerStyle"
    )]
    footer_style: Option<String>,
    background: String,
    foreground: String,
    accent: String,
    surface: String,
    font: String,
    motion: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    spacing: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    radius: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    typography: Option<String>,
    #[serde(default = "top_navigation", rename = "navigationStyle")]
    navigation_style: String,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Nav {
    label: String,
    path: String,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Page {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    spatial: Option<SpatialAnchor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    format_link: Option<FormatLink>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    presentation: Option<Presentation>,
    #[serde(default)]
    frame: Frame,
    id: String,
    path: String,
    title: String,
    description: String,
    template_id: String,
    blocks: Vec<Block>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct SpatialAnchor {
    x: i32,
    z: i32,
    #[serde(default)]
    ports: std::collections::BTreeMap<String, u8>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct FormatLink {
    parent_id: String,
    map: std::collections::BTreeMap<String, String>,
    #[serde(default)]
    fragments: Vec<String>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Presentation {
    mode: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    block_id: Option<String>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct Frame {
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation: Option<Vec<Nav>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    footer_style: Option<String>,
    navigation_style: String,
    composition: String,
}
impl Default for Frame {
    fn default() -> Self {
        Self {
            navigation: None,
            navigation_style: "inherit".into(),
            footer_style: None,
            composition: "inherit".into(),
        }
    }
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Template {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        rename = "footerStyle"
    )]
    footer_style: Option<String>,
    #[serde(default = "inherit_navigation", rename = "navigationStyle")]
    navigation_style: String,
    #[serde(default = "stack_composition")]
    composition: String,
    #[serde(default)]
    navigation: Vec<Nav>,
    id: String,
    name: String,
    blocks: Vec<Block>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Block {
    id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    version: Option<u8>,
    kind: String,
    title: String,
    text: String,
    href: String,
    #[serde(deserialize_with = "required_image")]
    image_url: Option<String>,
    collection_id: String,
    feature: String,
    layout: String,
    #[serde(default)]
    settings: Settings,
    #[serde(default)]
    children: Vec<Block>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Collection {
    id: String,
    name: String,
    path: String,
    description: String,
    template_id: String,
    fields: Vec<Field>,
    items: Vec<Item>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Field {
    id: String,
    label: String,
    r#type: String,
    required: bool,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Item {
    id: String,
    title: String,
    summary: String,
    body: String,
    status: String,
    values: std::collections::BTreeMap<String, Value>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct RecordDesign {
    #[serde(skip_serializing_if = "Option::is_none")]
    composition: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    regions: Option<std::collections::BTreeMap<String, String>>,
    #[serde(rename = "automaticTiers", skip_serializing_if = "Option::is_none")]
    automatic_tiers: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    preset: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    bindings: Option<std::collections::BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    hidden: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    order: Option<Vec<String>>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ObjectSize {
    width: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    width_px: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    height: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    offset: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    top: Option<u16>,
}
#[derive(Default, Deserialize, Serialize, Clone)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct WrapPosition {
    x: f64,
    y: f64,
}
#[derive(Default, Deserialize, Serialize, Clone)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct Settings {
    #[serde(skip_serializing_if = "Option::is_none")]
    sizing: Option<ObjectSize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    authoring_layer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    composed_content: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    magic_box: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text_flow: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    box_content: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    plain_text: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    site_header: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    wrap_position: Option<WrapPosition>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text_wrap: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    clickable: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    link_href: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    link_page_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text_style: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    heading_level: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    link_preview: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    personal_source: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    personal_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    interface_frame: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    interface_part: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    interface_layout: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    content_limit: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    content_featured: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    telemetry_view: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    telemetry_layout: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    telemetry_demo: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    editor_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    editor_syntax: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    editor_read_only: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    editor_wrap: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    keep_mounted: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pane_direction: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pane_ratio: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    game_part: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    embed_site: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    embed_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    directory_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    frame_height: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    record_design: Option<RecordDesign>,
    #[serde(skip_serializing_if = "Option::is_none")]
    resource_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    resource_preset: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    application_group: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    mailing_list_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    record_id: Option<Uuid>,
    #[serde(skip_serializing_if = "Option::is_none")]
    record_view: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    audio_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    initially_open: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    parent_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    action: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    target_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    snippet_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    snippet_version: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    overrides: Option<std::collections::BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    appearance: Option<Appearance>,

    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_edge: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_sticky: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    navigation_links: Option<Vec<Nav>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    columns: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ratio: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    gap: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    width: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    video_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    call_room: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    checkout_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    amount: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    currency: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    column_headers: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cells: Option<Vec<Vec<String>>>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct Snippet {
    id: String,
    name: String,
    description: String,
    versions: Vec<SnippetVersion>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
struct SnippetVersion {
    version: u8,
    root: Block,
    inputs: Vec<SnippetInput>,
}
#[derive(Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct SnippetInput {
    id: String,
    label: String,
    target_id: String,
    property: String,
}
#[derive(Default, Deserialize, Serialize, Clone)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct Appearance {
    #[serde(skip_serializing_if = "Option::is_none")]
    surface: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    align: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    space: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    device: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    mobile_columns: Option<String>,
}
fn registry() -> &'static Value {
    static REGISTRY: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    REGISTRY.get_or_init(|| {
        serde_json::from_str(include_str!("../../lib/capabilities.json"))
            .expect("checked-in capability registry")
    })
}
fn groups(d: &Definition) -> impl Iterator<Item = &[Block]> {
    d.pages
        .iter()
        .map(|p| p.blocks.as_slice())
        .chain(d.templates.iter().map(|t| t.blocks.as_slice()))
        .chain(
            d.snippets
                .iter()
                .flat_map(|s| s.versions.iter().map(|v| std::slice::from_ref(&v.root))),
        )
}
fn snippet_version<'a>(d: &'a Definition, b: &Block) -> Option<&'a SnippetVersion> {
    d.snippets
        .iter()
        .find(|s| Some(s.id.as_str()) == b.settings.snippet_id.as_deref())?
        .versions
        .iter()
        .find(|v| Some(v.version) == b.settings.snippet_version)
}
fn expanded(
    d: &Definition,
    blocks: &[Block],
    depth: usize,
    count: &mut usize,
    chain: &mut Vec<String>,
) -> ApiResult<()> {
    require(
        depth <= 6,
        "Expanded components may nest at most six levels",
    )?;
    for b in blocks {
        *count += 1;
        require(
            *count <= 300,
            "Expanded designs may contain at most 300 components",
        )?;
        if b.kind == "instance" {
            let v = snippet_version(d, b).ok_or_else(|| bad("Missing linked component version"))?;
            let key = format!(
                "{}@{}",
                b.settings.snippet_id.as_deref().unwrap_or(""),
                v.version
            );
            require(
                !chain.contains(&key),
                "Linked components cannot contain a reference cycle",
            )?;
            chain.push(key);
            expanded(d, std::slice::from_ref(&v.root), depth + 1, count, chain)?;
            chain.pop();
        } else {
            expanded(d, &b.children, depth + 1, count, chain)?;
        }
    }
    Ok(())
}
fn validate_library(d: &Definition) -> ApiResult<()> {
    require(
        d.snippets.len() <= 30 && unique(d.snippets.iter().map(|s| s.id.as_str())),
        "Invalid component library",
    )?;
    for snippet in &d.snippets {
        require(
            content::address(&snippet.id)
                && text(&snippet.name, 1, 100)
                && text(&snippet.description, 0, 500)
                && !snippet.versions.is_empty()
                && snippet.versions.len() <= 20,
            "Invalid reusable component",
        )?;
        let mut previous = 0;
        for v in &snippet.versions {
            require(
                v.version > previous
                    && v.version <= 20
                    && v.inputs.len() <= 30
                    && unique(v.inputs.iter().map(|i| i.id.as_str())),
                "Invalid component versions or inputs",
            )?;
            previous = v.version;
            let mut nodes = Vec::new();
            flatten(std::slice::from_ref(&v.root), 0, &mut nodes)?;
            require(
                !nodes.iter().any(|b| {
                    ["navigation", "layout"].contains(&b.kind.as_str())
                        && b.settings
                            .navigation_edge
                            .as_deref()
                            .is_some_and(|v| v != "flow")
                }),
                "Linked components contain page content; share edge navigation through a page template",
            )?;
            for input in &v.inputs {
                require(
                    content::address(&input.id)
                        && text(&input.label, 1, 80)
                        && ["title", "text", "href"].contains(&input.property.as_str())
                        && nodes
                            .iter()
                            .any(|b| b.id == input.target_id && b.kind != "instance"),
                    "Invalid component input target",
                )?;
            }
        }
    }
    for blocks in groups(d) {
        let mut nodes = Vec::new();
        flatten(blocks, 0, &mut nodes)?;
        for b in nodes.iter().filter(|b| b.kind == "instance") {
            let v = snippet_version(d, b).ok_or_else(|| bad("Missing linked component version"))?;
            if let Some(overrides) = &b.settings.overrides {
                require(overrides.len() <= 30, "Too many component overrides")?;
                for (id, value) in overrides {
                    let input = v
                        .inputs
                        .iter()
                        .find(|i| i.id == *id)
                        .ok_or_else(|| bad("Unknown component input"))?;
                    require(
                        text(
                            value,
                            0,
                            match input.property.as_str() {
                                "title" => 180,
                                "href" => 2000,
                                _ => 100000,
                            },
                        ) && (input.property != "href" || value.is_empty() || link(value)),
                        "Invalid component input value",
                    )?;
                }
            }
        }
        expanded(d, blocks, 0, &mut 0, &mut Vec::new())?;
    }
    for page in &d.pages {
        let mut composed = d
            .templates
            .iter()
            .find(|t| t.id == page.template_id)
            .map(|t| t.blocks.clone())
            .unwrap_or_default();
        composed.extend(page.blocks.clone());
        let mut flat = Vec::new();
        flatten(&composed, 0, &mut flat)?;
        require(
            unique(flat.iter().map(|b| b.id.as_str())),
            "Inherited and page components must have distinct identities",
        )?;
        expanded(d, &composed, 0, &mut 0, &mut Vec::new())?;
    }
    Ok(())
}
fn preserve_versions(previous: &Value, next: &Definition) -> ApiResult<()> {
    let previous: Definition =
        serde_json::from_value(previous.clone()).map_err(|_| bad("Invalid saved definition"))?;
    for old in &previous.snippets {
        if let Some(new) = next.snippets.iter().find(|s| s.id == old.id) {
            for v in &old.versions {
                if let Some(replacement) = new.versions.iter().find(|n| n.version == v.version) {
                    require(
                        serde_json::to_value(v).ok() == serde_json::to_value(replacement).ok(),
                        "Saved component versions are immutable; create a new version or import as a new component",
                    )?;
                }
            }
        }
    }
    Ok(())
}
// Saved old snapshots can outlive their destinations. Validate the live graph and
// library defaults, including every pinned dependency they actually use.
fn validate_page_links(
    d: &Definition,
    blocks: &[Block],
    checked: &mut HashSet<String>,
) -> ApiResult<()> {
    let mut nodes = Vec::new();
    flatten(blocks, 0, &mut nodes)?;
    for b in nodes {
        for id in [&b.settings.page_id, &b.settings.link_page_id]
            .into_iter()
            .flatten()
        {
            require(
                d.pages.iter().any(|p| p.id == *id),
                "A page link points to a missing page",
            )?;
        }
        if b.kind == "instance" {
            let key = format!(
                "{}@{}",
                b.settings.snippet_id.as_deref().unwrap_or(""),
                b.settings.snippet_version.unwrap_or(0)
            );
            if checked.insert(key) {
                let version =
                    snippet_version(d, b).ok_or_else(|| bad("Missing linked component version"))?;
                validate_page_links(d, std::slice::from_ref(&version.root), checked)?;
            }
        }
    }
    Ok(())
}
fn inherit_navigation() -> String {
    "inherit".into()
}
fn stack_composition() -> String {
    "stack".into()
}
fn video(s: &str) -> bool {
    s.strip_prefix("/api/assets/")
        .is_some_and(|id| Uuid::parse_str(id).is_ok_and(|u| u.to_string() == id))
}
fn checkout(s: &str) -> bool {
    link(s)
        && url::Url::parse(s).is_ok_and(|u| {
            u.host_str().is_some_and(|host| {
                [
                    "buy.stripe.com",
                    "checkout.stripe.com",
                    "paypal.me",
                    "ko-fi.com",
                    "payhip.com",
                    "gumroad.com",
                ]
                .iter()
                .any(|allowed| host == *allowed || host.ends_with(&format!(".{allowed}")))
            })
        })
}
fn flatten<'a>(blocks: &'a [Block], depth: usize, out: &mut Vec<&'a Block>) -> ApiResult<()> {
    require(
        depth <= 6 && blocks.len() <= 50,
        "At most six layout levels and 50 blocks per region",
    )?;
    for b in blocks {
        out.push(b);
        require(out.len() <= 300, "At most 300 nested modules")?;
        flatten(&b.children, depth + 1, out)?;
    }
    Ok(())
}
fn settings(b: &Block) -> ApiResult<()> {
    let s = &b.settings;
    require(
        s.text_wrap
            .as_deref()
            .is_none_or(|v| ["tight", "left", "right", "above"].contains(&v)),
        "Invalid text wrapping",
    )?;
    if let Some(p) = &s.wrap_position {
        require(
            p.x.is_finite()
                && p.y.is_finite()
                && (0.0..=100.0).contains(&p.x)
                && (0.0..=2400.0).contains(&p.y),
            "Invalid wrapped object position",
        )?;
    }
    if let Some(size) = &s.sizing {
        require(
            size.width_px
                .is_none_or(|w| w.is_finite() && (16.0..=12000.0).contains(&w)),
            "Invalid pixel width",
        )?;
        require(
            (5.0..=100.0).contains(&size.width)
                && size.offset.is_none_or(|v| (0.0..=95.0).contains(&v))
                && size.width + size.offset.unwrap_or(0.0) <= 100.01
                && size.height.is_none_or(|v| (32..=2400).contains(&v))
                && size.top.is_none_or(|v| v <= 2400),
            "Invalid object dimensions",
        )?;
    }
    require(
        s.link_href
            .as_deref()
            .is_none_or(|v| v.is_empty() || link(v))
            && s.link_page_id.as_deref().is_none_or(content::address),
        "Invalid object link",
    )?;
    require(
        s.text_style
            .as_deref()
            .is_none_or(|v| ["body", "heading", "quote", "highlight"].contains(&v)),
        "Invalid text style",
    )?;
    require(
        s.authoring_layer
            .as_ref()
            .is_none_or(|v| ["layout", "content"].contains(&v.as_str())),
        "Invalid authoring layer",
    )?;
    require(
        s.personal_source
            .as_deref()
            .is_none_or(|v| ["journal", "keepsake"].contains(&v))
            && s.personal_id
                .as_deref()
                .is_none_or(|v| v == "{{id}}" || content::address(v)),
        "Invalid personal entry binding",
    )?;
    let kernel = crate::workspace_interface::kernel();
    require(
        s.interface_frame
            .as_deref()
            .is_none_or(|v| kernel["frames"].get(v).is_some())
            && s.interface_part
                .as_deref()
                .is_none_or(|v| kernel["parts"].get(v).is_some())
            && s.interface_layout
                .as_deref()
                .is_none_or(|v| ["standard", "sidebar-right", "compact"].contains(&v))
            && s.content_limit.is_none_or(|v| (1..=60).contains(&v)),
        "Invalid interface or public content settings",
    )?;
    require(
        s.telemetry_view
            .as_deref()
            .is_none_or(|v| ["explorer", "map", "metrics", "issues"].contains(&v))
            && s.telemetry_layout
                .as_deref()
                .is_none_or(|v| ["map-first", "operations", "customer-impact"].contains(&v)),
        "Choose a supported telemetry presentation",
    )?;
    if let Some(d) = &s.record_design {
        let parts = [
            "media", "heading", "rating", "writing", "audio", "details", "source",
        ];
        require(
            d.composition
                .as_deref()
                .is_none_or(|v| ["stack", "split"].contains(&v))
                && d.regions.as_ref().is_none_or(|v| {
                    v.iter().all(|(k, v)| {
                        parts.contains(&k.as_str())
                            && ["lead", "main", "aside"].contains(&v.as_str())
                    })
                })
                && d.preset
                    .as_deref()
                    .is_none_or(|p| ["standard", "compact", "media", "message"].contains(&p))
                && d.bindings.as_ref().is_none_or(|v| {
                    v.iter().all(|(k, v)| {
                        ["image", "audio", "video", "rating", "group", "date"].contains(&k.as_str())
                            && content::address(v)
                    })
                })
                && d.order.as_ref().is_none_or(|v| {
                    v.len() <= 7
                        && v.iter().collect::<HashSet<_>>().len() == v.len()
                        && v.iter().all(|p| parts.contains(&p.as_str()))
                })
                && d.hidden.as_ref().is_none_or(|v| {
                    v.len() <= 8
                        && v.iter().collect::<HashSet<_>>().len() == v.len()
                        && v.iter()
                            .all(|p| p == "author" || parts.contains(&p.as_str()))
                }),
            "Invalid record appearance",
        )?;
    }

    require(
        s.editor_text.as_deref().is_none_or(|s| text(s, 0, 20000))
            && s.editor_syntax
                .as_deref()
                .is_none_or(|v| crate::projects::SYNTAXES.contains(&v))
            && s.pane_direction
                .as_deref()
                .is_none_or(|v| ["horizontal", "vertical"].contains(&v))
            && s.pane_ratio.is_none_or(|v| (15..=85).contains(&v)),
        "Invalid editor or pane settings",
    )?;
    require(
        b.kind != "split-pane" || b.children.len() == 2,
        "Split panes need exactly two child components",
    )?;
    require(
        s.game_part.as_deref().is_none_or(|v| {
            [
                "all",
                "status",
                "actions",
                "map",
                "inventory",
                "journal",
                "leaderboard",
            ]
            .contains(&v)
        }) && s.embed_site.as_deref().is_none_or(content::address)
            && s.embed_mode
                .as_deref()
                .is_none_or(|v| ["auto", "summary", "component", "page"].contains(&v))
            && s.directory_mode
                .as_deref()
                .is_none_or(|v| ["links", "previews"].contains(&v))
            && s.frame_height.is_none_or(|v| (200..=1600).contains(&v)),
        "Invalid game or embed settings",
    )?;
    require(
        !["hero", "markdown", "quote", "callout"].contains(&b.kind.as_str())
            || b.children.is_empty()
            || s.composed_content.unwrap_or(false),
        "Enter this section content before adding child components",
    )?;
    require(
        s.heading_level.is_none_or(|v| (1..=3).contains(&v))
            && s.link_preview
                .as_deref()
                .is_none_or(|v| ["auto", "custom", "none"].contains(&v))
            && (!s.composed_content.unwrap_or(false)
                || ["hero", "markdown", "quote", "callout"].contains(&b.kind.as_str())),
        "Invalid content composition or link presentation",
    )?;
    require(
        b.kind != "page-embed" || b.href.is_empty() || path(&b.href),
        "Choose a local page path for a native embed",
    )?;
    require(
        b.kind != "webpage"
            || b.href.is_empty()
            || (records::web_link(&b.href)
                && url::Url::parse(&b.href).is_ok_and(|u| u.port().is_none())),
        "Use an HTTPS webpage without a custom port",
    )?;
    require(
        b.kind != "embed" || b.href.is_empty() || crate::sources::embed_url(&b.href),
        "Use a supported SoundCloud, Spotify, YouTube or Vimeo link",
    )?;
    require(
        s.record_view.as_deref().is_none_or(|v| {
            [
                "table", "cards", "feed", "masonry", "reviews", "profiles", "board", "calendar",
                "chat", "inbox", "palace",
            ]
            .contains(&v)
        }) && s.audio_url.as_deref().is_none_or(video)
            && s.resource_preset.as_deref().is_none_or(content::address)
            && s.application_group
                .as_deref()
                .is_none_or(|v| b.kind == "layout" && ["shop", "coding"].contains(&v)),
        "Invalid application module",
    )?;
    require(
        b.version.is_none_or(|v| v == 1)
            && s.parent_path.as_deref().is_none_or(path)
            && s.action
                .as_deref()
                .is_none_or(|v| registry()["button"]["actions"].get(v).is_some())
            && s.target_id.as_deref().is_none_or(content::address)
            && s.snippet_id.as_deref().is_none_or(content::address)
            && s.snippet_version.is_none_or(|v| (1..=20).contains(&v)),
        "Invalid capability settings",
    )?;
    if let Some(a) = &s.appearance {
        require(
            a.surface
                .as_deref()
                .is_none_or(|v| ["plain", "panel", "accent"].contains(&v))
                && a.align
                    .as_deref()
                    .is_none_or(|v| ["start", "center", "end"].contains(&v))
                && a.space
                    .as_deref()
                    .is_none_or(|v| ["compact", "comfortable", "spacious"].contains(&v))
                && a.device
                    .as_deref()
                    .is_none_or(|v| ["all", "desktop", "mobile"].contains(&v))
                && a.mobile_columns
                    .as_deref()
                    .is_none_or(|v| ["stack", "keep"].contains(&v)),
            "Invalid component appearance",
        )?;
    }
    require(
        s.navigation_edge
            .as_deref()
            .is_none_or(|v| ["flow", "top", "left", "right", "bottom"].contains(&v))
            && s.navigation_mode
                .as_deref()
                .is_none_or(|v| ["expanded", "collapsible", "responsive"].contains(&v))
            && s.navigation_links.as_ref().is_none_or(|links| {
                links.len() <= 16 && links.iter().all(|n| text(&n.label, 1, 80) && link(&n.path))
            }),
        "Invalid navigation dock",
    )?;
    require(
        s.ratio
            .as_deref()
            .is_none_or(|v| ["even", "sidebar-left", "sidebar-right"].contains(&v)),
        "Invalid column proportions",
    )?;
    require(
        s.columns.is_none_or(|v| (1..=3).contains(&v))
            && s.gap
                .as_deref()
                .is_none_or(|v| ["small", "medium", "large"].contains(&v))
            && s.width
                .as_deref()
                .is_none_or(|v| ["wide", "reading"].contains(&v)),
        "Invalid layout settings",
    )?;
    require(
        s.video_url.as_deref().is_none_or(video)
            && s.call_room
                .as_deref()
                .is_none_or(|v| v.len() >= 8 && content::address(v))
            && s.checkout_url.as_deref().is_none_or(checkout)
            && s.amount
                .is_none_or(|v| v.is_finite() && (0.0..=1_000_000_000.0).contains(&v))
            && s.currency
                .as_deref()
                .is_none_or(|v| v.len() == 3 && v.bytes().all(|c| c.is_ascii_uppercase())),
        "Invalid module connection settings",
    )?;
    require(
        s.column_headers
            .as_ref()
            .is_none_or(|v| !v.is_empty() && v.len() <= 12 && v.iter().all(|s| text(s, 1, 80)))
            && s.cells.as_ref().is_none_or(|rows| {
                rows.len() <= 200
                    && rows
                        .iter()
                        .all(|r| r.len() <= 12 && r.iter().all(|c| text(c, 0, 1000)))
            }),
        "Spreadsheet limits exceeded",
    )?;
    if b.kind == "spreadsheet" {
        require(
            s.column_headers.is_some()
                && s.cells.is_some()
                && s.cells
                    .as_ref()
                    .unwrap()
                    .iter()
                    .all(|row| row.len() == s.column_headers.as_ref().unwrap().len()),
            "Spreadsheet rows must match its headers",
        )?;
    }
    require(
        registry()
            .get(&b.kind)
            .and_then(|r| r.get("container"))
            .and_then(Value::as_bool)
            .unwrap_or(false)
            || b.children.is_empty(),
        "Only layout modules can contain children",
    )?;
    Ok(())
}
fn top_navigation() -> String {
    "top".into()
}
fn required_image<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Option::deserialize(d)
}
fn require(ok: bool, message: &str) -> ApiResult<()> {
    if ok { Ok(()) } else { Err(bad(message)) }
}
fn text(s: &str, min: usize, max: usize) -> bool {
    s.trim().chars().count() >= min && s.chars().count() <= max && !s.contains('\0')
}
fn path(p: &str) -> bool {
    p.len() <= 300
        && (p == "/"
            || p.strip_prefix('/')
                .is_some_and(|s| s.split('/').all(content::address)))
}
pub fn valid_page_path(p: &str) -> bool {
    path(p)
}
fn link(s: &str) -> bool {
    path(s)
        || url::Url::parse(s).is_ok_and(|u| {
            u.scheme() == "https"
                && u.has_host()
                && u.username().is_empty()
                && u.password().is_none()
                && !s.chars().any(|c| c.is_whitespace() || c.is_control())
                && s.len() <= 2000
        })
}
fn image(s: &str) -> bool {
    s.strip_prefix("/api/media/")
        .is_some_and(|id| Uuid::parse_str(id).is_ok_and(|u| u.to_string() == id))
}
fn unique<'a>(items: impl Iterator<Item = &'a str>) -> bool {
    let mut seen = HashSet::new();
    items.into_iter().all(|v| seen.insert(v))
}
fn reserved(p: &str) -> bool {
    let first = p.split('/').nth(1).unwrap_or("");
    [
        "api",
        "studio",
        "sites",
        "_access",
        "_releases",
        "_next",
        "memories",
    ]
    .contains(&first)
        || (first == "journal" && p != "/journal")
}
impl Theme {
    pub(crate) fn images(&self) -> impl Iterator<Item = &str> {
        self.surfaces
            .iter()
            .flat_map(|surfaces| surfaces.values())
            .filter_map(|surface| surface.image_url.as_deref())
    }
    pub(crate) fn validate(&self) -> ApiResult<()> {
        require(
            [
                "top",
                "sidebar",
                "sidebar-right",
                "bottom",
                "minimal",
                "none",
            ]
            .contains(&self.navigation_style.as_str()),
            "Invalid navigation style",
        )?;
        require(
            self.spacing
                .as_deref()
                .is_none_or(|v| ["compact", "comfortable", "spacious"].contains(&v))
                && self
                    .radius
                    .as_deref()
                    .is_none_or(|v| ["square", "soft", "rounded"].contains(&v))
                && self
                    .typography
                    .as_deref()
                    .is_none_or(|v| ["small", "regular", "large"].contains(&v)),
            "Invalid theme tokens",
        )?;
        require(
            self.footer_style
                .as_deref()
                .is_none_or(|v| ["standard", "none"].contains(&v)),
            "Invalid theme footer",
        )?;
        if let Some(surfaces) = &self.surfaces {
            require(surfaces.len() <= 7, "Too many theme surfaces")?;
            for (key, surface) in surfaces {
                require(
                    [
                        "page", "header", "footer", "section", "text", "button", "image",
                    ]
                    .contains(&key.as_str()),
                    "Unknown theme surface",
                )?;
                for color in [&surface.background, &surface.foreground]
                    .into_iter()
                    .flatten()
                {
                    require(
                        color.len() == 7
                            && color.starts_with('#')
                            && color[1..].bytes().all(|b| b.is_ascii_hexdigit()),
                        "Invalid surface color",
                    )?;
                }
                if let Some(url) = &surface.image_url {
                    require(image(url), "Use an uploaded theme image")?;
                }
            }
        }
        for color in [
            &self.background,
            &self.foreground,
            &self.accent,
            &self.surface,
        ] {
            require(
                color.len() == 7
                    && color.starts_with('#')
                    && color[1..].bytes().all(|c| c.is_ascii_hexdigit()),
                "Use six-digit hex theme colors",
            )?;
        }
        require(
            ["serif", "sans"].contains(&self.font.as_str())
                && ["full", "reduced"].contains(&self.motion.as_str()),
            "Invalid theme setting",
        )?;
        Ok(())
    }
}
fn validate(value: Value) -> ApiResult<Definition> {
    require(
        serde_json::to_vec(&value)
            .map_err(|_| bad("Invalid site"))?
            .len()
            <= builder_limit("documentBytes"),
        "Site documents must be under 900 KB",
    )?;
    let d: Definition = serde_json::from_value(value)
        .map_err(|_| bad("Invalid or unknown site definition field"))?;
    require(
        [1, 2].contains(&d.schema_version)
            && content::address(&d.id)
            && text(&d.name, 1, 100)
            && text(&d.description, 0, 500)
            && text(&d.footer, 0, 500),
        "Invalid site identity or text",
    )?;
    d.theme.validate()?;
    require(
        d.pages.iter().all(|p| {
            p.frame
                .footer_style
                .as_deref()
                .is_none_or(|v| ["inherit", "standard", "none"].contains(&v))
        }) && d.templates.iter().all(|t| {
            t.footer_style
                .as_deref()
                .is_none_or(|v| ["inherit", "standard", "none"].contains(&v))
        }),
        "Invalid footer presentation",
    )?;
    if let Some(palace) = &d.page_palace {
        palaces::validate(&palace.layout)?;
        require(
            palace.pages.len() <= 200
                && palace.pages.values().collect::<HashSet<_>>().len() == palace.pages.len()
                && palace
                    .pages
                    .values()
                    .all(|id| d.pages.iter().any(|p| &p.id == id))
                && palace
                    .layout
                    .placements
                    .keys()
                    .all(|id| palace.pages.contains_key(id)),
            "Palace objects must refer to unique existing pages",
        )?;
    }
    for p in &d.pages {
        if let Some(anchor) = &p.spatial {
            require(
                (-2048..=2048).contains(&anchor.x)
                    && (-2048..=2048).contains(&anchor.z)
                    && anchor.ports.len() <= 100
                    && anchor
                        .ports
                        .iter()
                        .all(|(id, port)| content::address(id) && *port < 12),
                "Invalid room placement anchor",
            )?;
        }
        if let Some(nav) = &p.frame.navigation {
            require(
                nav.len() <= 16 && nav.iter().all(|n| text(&n.label, 1, 80) && link(&n.path)),
                "Invalid page navigation",
            )?;
        }
    }
    for page in &d.pages {
        let mut seen = HashSet::from([page.id.as_str()]);
        let mut current = page;
        while let Some(link) = &current.format_link {
            require(
                seen.insert(&link.parent_id),
                "Page formats cannot contain a cycle",
            )?;
            require(
                link.map.len() <= 300
                    && link.fragments.len() <= 301
                    && link
                        .map
                        .iter()
                        .all(|(k, v)| content::address(k) && content::address(v))
                    && link.map.values().collect::<HashSet<_>>().len() == link.map.len()
                    && link
                        .fragments
                        .iter()
                        .all(|f| f == "@frame" || content::address(f))
                    && link.fragments.iter().collect::<HashSet<_>>().len() == link.fragments.len(),
                "Invalid page format references",
            )?;
            current = d
                .pages
                .iter()
                .find(|p| p.id == link.parent_id)
                .ok_or_else(|| bad("A linked page format is missing its base page"))?;
        }
    }
    validate_library(&d)?;
    let mut checked = HashSet::new();
    for blocks in d
        .pages
        .iter()
        .map(|p| p.blocks.as_slice())
        .chain(d.templates.iter().map(|t| t.blocks.as_slice()))
        .chain(
            d.snippets
                .iter()
                .filter_map(|s| s.versions.last().map(|v| std::slice::from_ref(&v.root))),
        )
    {
        validate_page_links(&d, blocks, &mut checked)?;
    }
    require(
        d.logo_url.as_ref().is_none_or(|url| image(url)),
        "Invalid website image",
    )?;
    require(
        d.navigation.len() <= 16
            && d.navigation
                .iter()
                .all(|n| text(&n.label, 1, 80) && link(&n.path)),
        "Invalid navigation",
    )?;
    require(
        !d.pages.is_empty()
            && d.pages.len() <= builder_limit("pages")
            && d.templates.len() <= 30
            && d.collections.len() <= 30,
        "Site definition limits exceeded",
    )?;
    require(
        unique(d.pages.iter().map(|p| p.id.as_str()))
            && unique(d.templates.iter().map(|p| p.id.as_str()))
            && unique(d.collections.iter().map(|p| p.id.as_str())),
        "Duplicate IDs",
    )?;
    let paths: Vec<&str> = d
        .pages
        .iter()
        .map(|p| p.path.as_str())
        .chain(d.collections.iter().map(|c| c.path.as_str()))
        .collect();
    require(
        unique(paths.iter().copied())
            && paths.contains(&"/")
            && paths.iter().all(|p| path(p) && !reserved(p)),
        "Duplicate, reserved or invalid page paths; / is required",
    )?;
    let template = |id: &str| id.is_empty() || d.templates.iter().any(|t| t.id == id);
    for p in &d.pages {
        if let Some(presentation) = &p.presentation {
            require(
                ["auto", "summary", "component", "page", "link"]
                    .contains(&presentation.mode.as_str()),
                "Invalid page presentation",
            )?;
            if let Some(id) = &presentation.block_id {
                let mut blocks = Vec::new();
                if let Some(t) = d.templates.iter().find(|t| t.id == p.template_id) {
                    blocks.extend(t.blocks.clone());
                }
                blocks.extend(p.blocks.clone());
                let mut flat = Vec::new();
                flatten(&blocks, 0, &mut flat)?;
                require(
                    content::address(id) && flat.iter().any(|b| b.id == *id),
                    "Choose an existing component for the page presentation",
                )?;
            }
        }
        require(
            content::address(&p.id)
                && text(&p.title, 1, 180)
                && text(&p.description, 0, 500)
                && template(&p.template_id)
                && [
                    "inherit",
                    "top",
                    "sidebar",
                    "sidebar-right",
                    "bottom",
                    "minimal",
                    "none",
                ]
                .contains(&p.frame.navigation_style.as_str())
                && ["inherit", "stack", "magazine", "dashboard"]
                    .contains(&p.frame.composition.as_str()),
            "Invalid page or missing template",
        )?;
    }
    for t in &d.templates {
        require(
            content::address(&t.id)
                && text(&t.name, 1, 100)
                && [
                    "inherit",
                    "top",
                    "sidebar",
                    "sidebar-right",
                    "bottom",
                    "minimal",
                    "none",
                ]
                .contains(&t.navigation_style.as_str())
                && ["stack", "magazine", "dashboard"].contains(&t.composition.as_str())
                && t.navigation.len() <= 16
                && t.navigation
                    .iter()
                    .all(|n| text(&n.label, 1, 80) && link(&n.path)),
            "Invalid template",
        )?;
    }
    for blocks in groups(&d) {
        let mut flat = Vec::new();
        flatten(blocks, 0, &mut flat)?;
        require(
            unique(flat.iter().map(|b| b.id.as_str())),
            "Duplicate blocks or too many blocks",
        )?;
        for b in flat {
            settings(b)?;
            require(
                content::address(&b.id)
                    && registry().get(&b.kind).is_some()
                    && text(&b.title, 0, 180)
                    && text(&b.text, 0, 100000)
                    && (b.href.is_empty() || link(&b.href))
                    && b.image_url.as_ref().is_none_or(|s| image(s))
                    && [
                        "home",
                        "journal",
                        "collections",
                        "observatory",
                        "palace",
                        "about",
                    ]
                    .contains(&b.feature.as_str())
                    && ["grid", "list"].contains(&b.layout.as_str()),
                "Invalid block",
            )?;
            require(
                b.collection_id.is_empty() || content::address(&b.collection_id),
                "Invalid collection reference",
            )?;
            require(
                b.kind != "collection"
                    || b.collection_id.is_empty()
                    || d.collections.iter().any(|c| c.id == b.collection_id),
                "Missing collection",
            )?;
        }
    }
    for c in &d.collections {
        require(
            content::address(&c.id)
                && text(&c.name, 1, 100)
                && text(&c.description, 0, 500)
                && c.path != "/"
                && template(&c.template_id)
                && c.fields.len() <= 20
                && c.items.len() <= 500,
            "Invalid collection",
        )?;
        require(
            !paths.iter().any(|p| p.starts_with(&format!("{}/", c.path))),
            "A collection owns its child paths",
        )?;
        require(
            unique(c.fields.iter().map(|f| f.id.as_str()))
                && unique(c.items.iter().map(|i| i.id.as_str())),
            "Duplicate fields or items",
        )?;
        for f in &c.fields {
            require(
                content::address(&f.id)
                    && !["title", "summary", "body", "id"].contains(&f.id.as_str())
                    && text(&f.label, 1, 100)
                    && [
                        "text", "markdown", "number", "date", "url", "image", "video", "boolean",
                    ]
                    .contains(&f.r#type.as_str()),
                "Invalid custom field",
            )?;
        }
        for i in &c.items {
            require(
                content::address(&i.id)
                    && text(&i.title, 1, 180)
                    && text(&i.summary, 0, 500)
                    && text(&i.body, 0, 100000)
                    && ["draft", "published"].contains(&i.status.as_str()),
                "Invalid collection item",
            )?;
            require(
                i.values.keys().all(|k| c.fields.iter().any(|f| f.id == *k)),
                "Unknown item field",
            )?;
            for f in &c.fields {
                let v = i.values.get(&f.id);
                if v.is_none() || v == Some(&json!("")) {
                    require(!f.required, "Missing required item field")?;
                    continue;
                }
                let v = v.unwrap();
                let valid = match f.r#type.as_str() {
                    "number" => v.is_number(),
                    "boolean" => v.is_boolean(),
                    "url" => v.as_str().is_some_and(link),
                    "image" => v.as_str().is_some_and(image),
                    "video" => v.as_str().is_some_and(video),
                    "date" => v.as_str().is_some_and(|s| {
                        chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d")
                            .is_ok_and(|d| d.to_string() == s)
                    }),
                    _ => v.as_str().is_some_and(|s| text(s, 0, 100000)),
                };
                require(valid, "Invalid custom field value")?;
            }
        }
    }
    Ok(d)
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/sites/{id}/merge",
            post(merge_kit).layer(DefaultBodyLimit::max(4 * 1024 * 1024)),
        )
        .route("/api/sites", get(public_index))
        .route("/api/sites/{id}", get(public_site))
        .route("/api/admin/sites", get(index).post(create))
        .route("/api/admin/site-kits", post(create_kit))
        .route(
            "/api/admin/sites/{id}",
            get(read).put(save).delete(delete_site),
        )
        .route("/api/admin/sites/{id}/publish", post(publish))
        .route("/api/admin/sites/{id}/unpublish", post(unpublish))
        .route("/api/admin/sites/{id}/preview", get(preview))
        .route("/api/admin/sites/{id}/versions", get(versions))
        .route("/api/admin/sites/{id}/versions/{version}", get(version))
        .route("/api/admin/sites/{id}/restore", post(restore))
        .route(
            "/api/admin/sites/{id}/collaboration",
            get(collaboration).post(collaborate),
        )
        .route("/api/admin/sites/{id}/presence", post(presence))
}
pub async fn seed(s: &AppState) -> ApiResult<()> {
    let value: Value =
        serde_json::from_str(include_str!("../default-site.json")).expect("bundled site");
    validate(value.clone())?;
    sqlx::query("INSERT INTO site_projects(id,draft,published,published_revision) VALUES('main',$1,$1,1) ON CONFLICT DO NOTHING").bind(&value).execute(&s.pool).await?;
    sqlx::query("INSERT INTO site_versions(site_id,revision,definition) SELECT id,revision,draft FROM site_projects WHERE id='main' ON CONFLICT DO NOTHING").execute(&s.pool).await?;
    Ok(())
}
fn record(r: sqlx::postgres::PgRow) -> Value {
    let raw: Value = r.get("draft");
    let draft = serde_json::from_value::<Definition>(raw.clone())
        .and_then(serde_json::to_value)
        .unwrap_or(raw);
    json!({"id":r.get::<String,_>("id"),"revision":r.get::<i64,_>("revision"),"publishedRevision":r.get::<Option<i64>,_>("published_revision"),"draft":draft})
}

fn scoped_record(row: sqlx::postgres::PgRow, role: &str) -> ApiResult<Value> {
    let mut value = record(row);
    if role == "viewer" {
        value["draft"] = visible_definition(value["draft"].take())?;
    }
    value["access"] = json!(role);
    Ok(value)
}
async fn index(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<Value>> {
    let actor = accounts::actor(&s, &h).await?;
    let grants = document_access::library_grants(&s, &actor).await?;
    let rows = sqlx::query("SELECT id,revision,published_revision,draft FROM site_projects WHERE id=ANY($1) AND id <> 'studio-interface' ORDER BY id")
        .bind(grants.keys().collect::<Vec<_>>()).fetch_all(&s.pool).await?;
    let mut sites = Vec::new();
    for row in rows {
        let role = &grants[row.get::<&str, _>("id")];
        sites.push(scoped_record(row, role)?);
    }
    Ok(Json(json!({"sites":sites})))
}
async fn public_index(State(s): State<AppState>) -> ApiResult<Json<Value>> {
    let rows=sqlx::query("SELECT id,published->>'name' AS name FROM site_projects WHERE published IS NOT NULL AND NOT EXISTS(SELECT 1 FROM document_access a WHERE a.site_id=site_projects.id) ORDER BY id").fetch_all(&s.pool).await?;
    Ok(Json(
        json!({"sites":rows.iter().map(|r|json!({"id":r.get::<String,_>("id"),"name":r.get::<String,_>("name")})).collect::<Vec<_>>()}),
    ))
}
async fn read(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    crate::workspace_interface::access(&s, &h, &id).await?;
    let actor = document_access::require(&s, &h, &id, false).await?;
    let row =
        sqlx::query("SELECT id,revision,published_revision,draft FROM site_projects WHERE id=$1")
            .bind(id)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    Ok(Json(scoped_record(row, &actor.role)?))
}
async fn public_site(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    // Serve the last explicitly shared snapshot for existing public sites. A
    // pre-upgrade draft may be newer and must not leak during migration.
    let row = sqlx::query(
        "SELECT p.published,p.published_revision,d.visibility
        FROM site_projects p LEFT JOIN document_access d ON p.id=d.site_id WHERE p.id=$1",
    )
    .bind(&id)
    .fetch_optional(&s.pool)
    .await?
    .ok_or_else(missing)?;
    if row.get::<Option<&str>, _>("visibility") == Some("restricted") {
        document_access::require(&s, &h, &id, false)
            .await
            .map_err(|_| missing())?;
        let saved = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1")
            .bind(&id)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
        return Ok(Json(
            json!({"site":visible_definition(saved.get("draft"))?,"revision":saved.get::<i64,_>("revision")}),
        ));
    }
    let public = row
        .get::<Option<Value>, _>("published")
        .ok_or_else(missing)?;
    Ok(Json(
        json!({"site": public,"revision":row.get::<i64,_>("published_revision")}),
    ))
}
async fn preview(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    crate::workspace_interface::access(&s, &h, &id).await?;
    let actor = document_access::require(&s, &h, &id, false).await?;
    let row = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1")
        .bind(id)
        .fetch_optional(&s.pool)
        .await?
        .ok_or_else(missing)?;
    let mut site = row.get("draft");
    if actor.role == "viewer" {
        site = visible_definition(site)?;
    }
    Ok(Json(
        json!({"site":site,"revision":row.get::<i64,_>("revision")}),
    ))
}
pub(crate) fn has_asset(value: Value, url: &str, viewer: bool) -> bool {
    serde_json::from_value::<Definition>(value).is_ok_and(|mut d| {
        if viewer {
            prune_private(&mut d);
        }
        contains_media_reference(&d, url)
    })
}
fn contains_media_reference(d: &Definition, url: &str) -> bool {
    fn in_blocks(blocks: &[Block], url: &str) -> bool {
        blocks.iter().any(|b| {
            b.image_url.as_deref() == Some(url)
                || b.settings.video_url.as_deref() == Some(url)
                || b.settings.audio_url.as_deref() == Some(url)
                || in_blocks(&b.children, url)
        })
    }
    d.theme.images().any(|image| image == url)
        || d.logo_url.as_deref() == Some(url)
        || groups(d).any(|blocks| in_blocks(blocks, url))
        || d.collections.iter().any(|c| {
            c.fields
                .iter()
                .filter(|f| ["image", "video"].contains(&f.r#type.as_str()))
                .any(|f| {
                    c.items
                        .iter()
                        .any(|i| i.values.get(&f.id).and_then(Value::as_str) == Some(url))
                })
        })
}
async fn public_reference_connection(conn: &mut sqlx::PgConnection, url: &str) -> ApiResult<bool> {
    let rows: Vec<Value> = sqlx::query_scalar("SELECT published FROM site_projects WHERE published IS NOT NULL AND NOT EXISTS(SELECT 1 FROM document_access a WHERE a.site_id=site_projects.id AND a.visibility='restricted') AND jsonb_path_exists(published, '$.** ? (@ == $url)', jsonb_build_object('url', to_jsonb($1::text)))").bind(url).fetch_all(conn).await?;
    Ok(rows.into_iter().any(|v| {
        serde_json::from_value::<Definition>(v).is_ok_and(|d| contains_media_reference(&d, url))
    }))
}
pub async fn public_reference(pool: &PgPool, url: &str) -> ApiResult<bool> {
    let mut conn = pool.acquire().await?;
    if public_reference_connection(&mut conn, url).await? {
        return Ok(true);
    }
    drop(conn);
    records::public_media(pool, url).await
}
/// All indirectly reachable data must honor the document's current visibility,
/// including clients still calling the legacy publication endpoint.
pub(crate) async fn shared_definition<'e>(
    conn: impl sqlx::Executor<'e, Database = sqlx::Postgres>,
    site: &str,
) -> ApiResult<Option<Value>> {
    Ok(sqlx::query_scalar(
        "SELECT p.published FROM site_projects p
          LEFT JOIN document_access d ON d.site_id=p.id
          WHERE p.id=$1 AND p.published IS NOT NULL
            AND (p.id='main' OR d.visibility='public')",
    )
    .bind(site)
    .fetch_optional(conn)
    .await?)
}
pub async fn published_resource(pool: &PgPool, site: &str, id: Uuid) -> ApiResult<bool> {
    let Some(value) = shared_definition(pool, site).await? else {
        return Ok(false);
    };
    resource_reachable(value, id)
}
pub async fn published_mailing_list(pool: &PgPool, site: &str, id: Uuid) -> ApiResult<bool> {
    let Some(value) = shared_definition(pool, site).await? else {
        return Ok(false);
    };
    let d: Definition = serde_json::from_value(value).map_err(|_| bad("Invalid published site"))?;
    Ok(mailing_reachable(&d, id))
}
fn mailing_reachable(d: &Definition, id: Uuid) -> bool {
    fn contains(d: &Definition, blocks: &[Block], id: Uuid, depth: usize) -> bool {
        depth <= 6
            && blocks.iter().any(|b| {
                (b.kind == "mailing-list" && b.settings.mailing_list_id == Some(id))
                    || contains(d, &b.children, id, depth + 1)
                    || (b.kind == "instance"
                        && snippet_version(d, b).is_some_and(|v| {
                            contains(d, std::slice::from_ref(&v.root), id, depth + 1)
                        }))
            })
    }
    let template_contains = |template_id: &str| {
        d.templates
            .iter()
            .find(|t| t.id == template_id)
            .is_some_and(|t| contains(d, &t.blocks, id, 0))
    };
    // Stored presets and unused snippet versions do not open a signup endpoint.
    d.pages
        .iter()
        .any(|p| contains(d, &p.blocks, id, 0) || template_contains(&p.template_id))
        || d.collections.iter().any(|c| {
            c.items.iter().any(|i| i.status == "published") && template_contains(&c.template_id)
        })
}
pub(crate) fn resource_reachable(value: Value, id: Uuid) -> ApiResult<bool> {
    let d: Definition = serde_json::from_value(value).map_err(|_| bad("Invalid published site"))?;
    fn contains(blocks: &[Block], id: Uuid) -> bool {
        blocks.iter().any(|b| {
            (["records", "game", "editor-workspace", "telemetry"].contains(&b.kind.as_str())
                && b.settings.resource_id == Some(id))
                || contains(&b.children, id)
        })
    }
    Ok(groups(&d).any(|blocks| contains(blocks, id)))
}
async fn check_media(
    tx: &mut sqlx::PgConnection,
    d: &Definition,
    actor: &accounts::Actor,
) -> ApiResult<()> {
    let mut flat = Vec::new();
    for blocks in groups(d) {
        flatten(blocks, 0, &mut flat)?;
    }
    let mut images: HashSet<&str> = flat.iter().filter_map(|b| b.image_url.as_deref()).collect();
    if let Some(url) = &d.logo_url {
        images.insert(url);
    }
    images.extend(d.theme.images());
    for b in &flat {
        require(
            b.settings.record_id.is_none() || b.settings.resource_id.is_some(),
            "An entry embed needs a data source",
        )?;
        if let Some(id) = b.settings.mailing_list_id {
            let exists: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM mailing_lists WHERE id=$1 AND site_id=$2)",
            )
            .bind(id)
            .bind(&d.id)
            .fetch_one(&mut *tx)
            .await?;
            require(exists, "Connect a mailing list belonging to this website")?;
        }
        if let Some(id) = b.settings.resource_id {
            let exists: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM app_resources WHERE id=$1 AND site_id=$2)",
            )
            .bind(id)
            .bind(&d.id)
            .fetch_one(&mut *tx)
            .await?;
            require(exists, "Connect a data source belonging to this website")?;
            if b.kind == "telemetry" || b.kind == "records" {
                let definition: Value =
                    sqlx::query_scalar("SELECT definition FROM app_resources WHERE id=$1")
                        .bind(id)
                        .fetch_one(&mut *tx)
                        .await?;
                require(
                    (b.kind == "telemetry") == definition["telemetry"].as_bool().unwrap_or(false),
                    "Telemetry modules require telemetry sources; record modules require entry sources",
                )?;
            }
        }
    }
    let mut videos: HashSet<&str> = flat
        .iter()
        .flat_map(|b| {
            [
                b.settings.video_url.as_deref(),
                b.settings.audio_url.as_deref(),
            ]
            .into_iter()
            .flatten()
        })
        .collect();
    for c in &d.collections {
        for f in &c.fields {
            for i in &c.items {
                if let Some(v) = i
                    .values
                    .get(&f.id)
                    .and_then(Value::as_str)
                    .filter(|v| !v.is_empty())
                {
                    if f.r#type == "image" {
                        images.insert(v);
                    }
                    if f.r#type == "video" {
                        videos.insert(v);
                    }
                }
            }
        }
    }
    for (urls, table) in [(images, "media"), (videos, "video_assets")] {
        for url in urls {
            let id = Uuid::parse_str(url.rsplit('/').next().unwrap())
                .map_err(|_| bad("Invalid media reference"))?;
            records::attach_asset(tx, table, id, actor).await?;
            if table == "video_assets" {
                let mime: String = sqlx::query_scalar("SELECT mime FROM video_assets WHERE id=$1")
                    .bind(id)
                    .fetch_one(&mut *tx)
                    .await?;
                require(
                    flat.iter().all(|b| {
                        b.settings.audio_url.as_deref() != Some(url) || mime.starts_with("audio/")
                    }),
                    "Audio players need an audio upload",
                )?;
                require(
                    flat.iter().all(|b| {
                        b.settings.video_url.as_deref() != Some(url) || mime.starts_with("video/")
                    }),
                    "Video players need a video upload",
                )?;
            }
            let scope: Option<String> =
                sqlx::query_scalar(&format!("SELECT site_id FROM {table} WHERE id=$1"))
                    .bind(id)
                    .fetch_optional(&mut *tx)
                    .await?
                    .ok_or_else(|| bad("Upload media before attaching it"))?;
            if actor.role == "owner" {
                if scope.is_none() {
                    sqlx::query(&format!(
                        "UPDATE {table} SET site_id=$2 WHERE id=$1 AND site_id IS NULL"
                    ))
                    .bind(id)
                    .bind(&d.id)
                    .execute(&mut *tx)
                    .await?;
                }
            } else if scope.as_deref() != Some(d.id.as_str()) {
                let public = public_reference_connection(tx, url).await?;
                // A text field containing a private URL is not a media grant.
                let retained =
                    sqlx::query_scalar::<_, Value>("SELECT draft FROM site_projects WHERE id=$1")
                        .bind(&d.id)
                        .fetch_optional(&mut *tx)
                        .await?
                        .is_some_and(|v| has_asset(v, url, false));
                require(
                    public || retained,
                    "This private owner upload is not shared with collaborators",
                )?;
            }
        }
    }
    Ok(())
}
pub(crate) async fn snapshot(
    tx: &mut sqlx::PgConnection,
    id: &str,
    revision: i64,
    value: &Value,
    author: Option<Uuid>,
) -> ApiResult<bool> {
    sqlx::query(
        "INSERT INTO site_versions(site_id,revision,definition,author_id) VALUES($1,$2,$3,$4)",
    )
    .bind(id)
    .bind(revision)
    .bind(value)
    .bind(author)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM site_versions WHERE site_id=$1 AND revision NOT IN (SELECT revision FROM site_versions WHERE site_id=$1 ORDER BY revision DESC LIMIT 50) AND NOT EXISTS(SELECT 1 FROM workspace_interface i WHERE i.site_id=site_versions.site_id AND (i.active_revision=site_versions.revision OR i.previous_revision=site_versions.revision))").bind(id).execute(&mut *tx).await?;
    let public: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM document_access WHERE site_id=$1 AND visibility='public')",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if public {
        sync_public(tx, id).await?;
    }
    Ok(public)
}
/// Commit a user document and return exactly the revision visible to its
/// editor. Every write path, including merges and collaborative patches, uses
/// the same snapshot, access role and link revision.
async fn commit_document(
    mut tx: sqlx::Transaction<'_, sqlx::Postgres>,
    row: sqlx::postgres::PgRow,
    actor: &accounts::Actor,
) -> ApiResult<Json<Value>> {
    let public = snapshot(
        &mut tx,
        row.get("id"),
        row.get("revision"),
        &row.get("draft"),
        actor.account_id,
    )
    .await?;
    crate::document_history::save(
        &mut tx,
        row.get("id"),
        row.get("revision"),
        &row.get("draft"),
        actor.account_id,
    )
    .await?;
    let mut saved = scoped_record(row, &actor.role)?;
    if public {
        saved["publishedRevision"] = saved["revision"].clone();
    }
    tx.commit().await?;
    Ok(Json(saved))
}
async fn create(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(value): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    create_site(&s, &h, value, vec![], vec![], vec![]).await
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct KitSource {
    #[serde(default, rename = "telemetryConfig")]
    telemetry_config: Option<crate::telemetry::Definition>,
    id: Uuid,
    definition: records::Definition,
    #[serde(default)]
    records: Vec<records::Input>,
    #[serde(default, rename = "recordIds")]
    record_ids: Vec<Uuid>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SiteKit {
    site: Value,
    resources: Vec<KitSource>,
    #[serde(default)]
    links: Vec<KitLink>,
    #[serde(default)]
    palaces: Vec<KitPalace>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct KitLink {
    from: Uuid,
    to: Uuid,
    label: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct KitPalace {
    resource_id: Uuid,
    layout: crate::palaces::Layout,
}
pub(crate) async fn create_kit(
    State(s): State<AppState>,
    h: HeaderMap,
    ApiJson(input): ApiJson<SiteKit>,
) -> ApiResult<Json<Value>> {
    create_site(
        &s,
        &h,
        input.site,
        input.resources,
        input.links,
        input.palaces,
    )
    .await
}
async fn create_site(
    s: &AppState,
    h: &HeaderMap,
    value: Value,
    resources: Vec<KitSource>,
    links: Vec<KitLink>,
    palaces: Vec<KitPalace>,
) -> ApiResult<Json<Value>> {
    origin(s, h)?;
    let actor = accounts::owner(s, h).await?;
    let d = validate(value.clone())?;
    let mut tx = s.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(783127)")
        .execute(&mut *tx)
        .await?;
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM site_projects WHERE id <> 'studio-interface'")
            .fetch_one(&mut *tx)
            .await?;
    require(
        count < builder_limit("documents") as i64,
        "This workspace has reached its document limit",
    )?;

    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM site_projects WHERE id=$1)")
        .bind(&d.id)
        .fetch_one(&mut *tx)
        .await?;
    if exists {
        return Err(ApiError(StatusCode::CONFLICT,"A website with this ID already exists; choose it from the website list or use another ID".into()));
    }
    let row=sqlx::query("INSERT INTO site_projects(id,draft) VALUES($1,$2) RETURNING id,draft,revision,published_revision").bind(&d.id).bind(&value).fetch_one(&mut *tx).await?;
    sqlx::query("INSERT INTO document_access(site_id,owner_id) VALUES($1,$2)")
        .bind(&d.id)
        .bind(actor.account_id)
        .execute(&mut *tx)
        .await?;
    attach_kit(&mut tx, &d.id, &actor, resources, links, palaces).await?;
    check_media(&mut tx, &d, &actor).await?;
    commit_document(tx, row, &actor).await
}
async fn attach_kit(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    site_id: &str,
    actor: &accounts::Actor,
    resources: Vec<KitSource>,
    links: Vec<KitLink>,
    palaces: Vec<KitPalace>,
) -> ApiResult<()> {
    let existing: i64 = sqlx::query_scalar("SELECT count(*) FROM app_resources WHERE site_id=$1")
        .bind(site_id)
        .fetch_one(&mut **tx)
        .await?;
    require(
        existing + resources.len() as i64 <= 30,
        "A website can contain at most 30 data sources",
    )?;
    require(
        resources.len() <= 30
            && resources.iter().map(|r| r.id).collect::<HashSet<_>>().len() == resources.len(),
        "Choose at most 30 distinct data sources",
    )?;
    for source in resources {
        records::definition(&source.definition)?;
        if let Some(game) = &source.definition.game {
            crate::games::attach(tx, game, site_id, actor).await?;
        }
        sqlx::query("INSERT INTO app_resources(id,site_id,definition) VALUES($1,$2,$3)")
            .bind(source.id)
            .bind(site_id)
            .bind(serde_json::to_value(&source.definition).unwrap())
            .execute(&mut **tx)
            .await?;
        if let Some(config) = &source.telemetry_config {
            require(
                source.definition.telemetry.unwrap_or(false),
                "Telemetry configuration needs a telemetry source",
            )?;
            config.validate()?;
            sqlx::query(
                "INSERT INTO telemetry_settings(resource_id,document,revision) VALUES($1,$2,1)",
            )
            .bind(source.id)
            .bind(serde_json::to_value(config).unwrap())
            .execute(&mut **tx)
            .await?;
        }
        records::seed_records(
            tx,
            site_id,
            source.id,
            &source.definition,
            source.records,
            source.record_ids,
            actor,
        )
        .await?;
    }
    require(
        links.len() <= 500 && palaces.len() <= 30,
        "Content package has too many links or palaces",
    )?;
    for link in links {
        require(
            link.from != link.to && text(&link.label, 1, 60),
            "Invalid content connection",
        )?;
        let n:i64=sqlx::query_scalar("SELECT count(*) FROM app_records a JOIN app_resources r ON r.id=a.resource_id WHERE r.site_id=$1 AND a.id IN($2,$3)").bind(site_id).bind(link.from).bind(link.to).fetch_one(&mut **tx).await?;
        require(
            n == 2,
            "Imported connections must join entries in the new website",
        )?;
        sqlx::query("INSERT INTO record_links(id,from_record,to_record,label,created_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING").bind(Uuid::new_v4()).bind(link.from).bind(link.to).bind(link.label).bind(records::principal(actor)).execute(&mut **tx).await?;
    }
    for palace in palaces {
        crate::palaces::validate(&palace.layout)?;
        let definition: Value =
            sqlx::query_scalar("SELECT definition FROM app_resources WHERE site_id=$1 AND id=$2")
                .bind(site_id)
                .bind(palace.resource_id)
                .fetch_optional(&mut **tx)
                .await?
                .ok_or_else(|| bad("Palace must use a source in the new website"))?;
        for id in palace.layout.placements.keys() {
            let exists: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM app_records WHERE resource_id=$1 AND id=$2)",
            )
            .bind(palace.resource_id)
            .bind(id)
            .fetch_one(&mut **tx)
            .await?;
            require(exists, "Palace placements must use imported entries")?;
        }
        let principal = if definition["scope"] == "own" {
            records::principal(actor)
        } else {
            String::new()
        };
        sqlx::query("INSERT INTO palace_layouts(resource_id,principal,document) VALUES($1,$2,$3)")
            .bind(palace.resource_id)
            .bind(principal)
            .bind(serde_json::to_value(palace.layout).unwrap())
            .execute(&mut **tx)
            .await?;
    }
    Ok(())
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MergeKit {
    revision: i64,
    kit: SiteKit,
}
async fn merge_kit(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(mut input): ApiJson<MergeKit>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = accounts::owner(&s, &h).await?;
    for source in &mut input.kit.resources {
        source.definition.read = "workspace".into();
    }
    let d = validate(input.kit.site.clone())?;
    require(d.id == id, "Merge destination must match the website")?;
    let mut tx = s.pool.begin().await?;
    let row = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1 FOR UPDATE")
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    if row.get::<i64, _>("revision") != input.revision {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "The destination changed. Review the merge again".into(),
        ));
    }
    let previous: Value = row.get("draft");
    // Compare normalised contracts: old snapshots may omit fields with current defaults.
    let canonical_previous = serde_json::to_value(validate(previous.clone())?).unwrap();
    let canonical_next = serde_json::to_value(&d).unwrap();
    for key in ["pages", "templates", "collections", "snippets"] {
        if let Some(items) = canonical_previous[key].as_array() {
            let next = canonical_next[key]
                .as_array()
                .ok_or_else(|| bad("Invalid merge document"))?;
            require(
                items.iter().all(|old| next.iter().any(|n| n == old)),
                "Merges must preserve existing pages, templates and content",
            )?;
        }
    }
    for key in ["id", "name", "description", "footer", "theme"] {
        require(
            canonical_previous[key] == canonical_next[key],
            "Merges must preserve the destination identity and theme",
        )?;
    }
    preserve_versions(&previous, &d)?;
    attach_kit(
        &mut tx,
        &id,
        &actor,
        input.kit.resources,
        input.kit.links,
        input.kit.palaces,
    )
    .await?;
    check_media(&mut tx, &d, &actor).await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$2,revision=revision+1,updated_at=now() WHERE id=$1 RETURNING id,draft,revision,published_revision").bind(&id).bind(&input.kit.site).fetch_one(&mut *tx).await?;
    commit_document(tx, row, &actor).await
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Save {
    revision: i64,
    definition: Value,
}
async fn save(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Save>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = crate::document_access::editor(&s, &h, &id).await?;
    crate::workspace_interface::access(&s, &h, &id).await?;
    let d = validate(input.definition.clone())?;
    require(id == d.id, "Site IDs cannot change")?;
    let mut tx = s.pool.begin().await?;
    let previous: Value =
        sqlx::query_scalar("SELECT draft FROM site_projects WHERE id=$1 FOR UPDATE")
            .bind(&id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(missing)?;
    preserve_versions(&previous, &d)?;
    check_media(&mut tx, &d, &actor).await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$3,revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$2 RETURNING id,draft,revision,published_revision").bind(&id).bind(input.revision).bind(&input.definition).fetch_optional(&mut *tx).await?.ok_or_else(||ApiError(StatusCode::CONFLICT,"Site changed; reload before saving".into()))?;
    commit_document(tx, row, &actor).await
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Revision {
    revision: i64,
}
async fn publish(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Revision>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    require(
        id != crate::workspace_interface::ID,
        "Try and activate the interface in Interface settings",
    )?;
    let actor = accounts::owner(&s, &h).await?;
    let mut tx = s.pool.begin().await?;
    let row = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1 FOR UPDATE")
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    if row.get::<i64, _>("revision") != input.revision {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Draft changed; save and review again".into(),
        ));
    }
    let mut d = validate(row.get("draft"))?;
    check_media(&mut tx, &d, &actor).await?;
    prune_private(&mut d);
    let public = serde_json::to_value(d).map_err(|_| bad("Invalid site"))?;
    sqlx::query("UPDATE site_projects SET published=$2,published_revision=revision WHERE id=$1")
        .bind(id)
        .bind(public)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"publishedRevision":input.revision})))
}
/// Unused library versions remain private even when the site is published.
fn prune_library(d: &mut Definition) {
    let templates: HashSet<String> = d
        .pages
        .iter()
        .map(|p| p.template_id.clone())
        .chain(d.collections.iter().map(|c| c.template_id.clone()))
        .collect();
    d.templates.retain(|t| templates.contains(&t.id));
    fn references(blocks: &[Block], pending: &mut Vec<(String, u8)>) {
        for b in blocks {
            if b.kind == "instance"
                && let (Some(id), Some(version)) =
                    (&b.settings.snippet_id, b.settings.snippet_version)
            {
                pending.push((id.clone(), version));
            }
            references(&b.children, pending);
        }
    }
    let mut pending = Vec::new();
    for blocks in d
        .pages
        .iter()
        .map(|p| p.blocks.as_slice())
        .chain(d.templates.iter().map(|t| t.blocks.as_slice()))
    {
        references(blocks, &mut pending);
    }
    let mut used = HashSet::new();
    while let Some((id, version)) = pending.pop() {
        if !used.insert((id.clone(), version)) {
            continue;
        }
        if let Some(v) = d
            .snippets
            .iter()
            .find(|s| s.id == id)
            .and_then(|s| s.versions.iter().find(|v| v.version == version))
        {
            references(std::slice::from_ref(&v.root), &mut pending);
        }
    }
    for s in &mut d.snippets {
        s.versions
            .retain(|v| used.contains(&(s.id.clone(), v.version)));
    }
    d.snippets.retain(|s| !s.versions.is_empty());
}
async fn versions(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    accounts::actor(&s, &h).await?;
    crate::workspace_interface::access(&s, &h, &id).await?;
    if crate::document_history::managed(&id) {
        crate::document_access::editor(&s, &h, &id).await?;
        return Ok(Json(crate::document_history::versions(&s, &id).await?));
    }
    let rows = sqlx::query(
        "SELECT site_versions.revision,site_versions.created_at,coalesce(accounts.display_name,'Owner') AS author FROM site_versions LEFT JOIN accounts ON accounts.id=site_versions.author_id WHERE site_id=$1 ORDER BY site_versions.revision DESC",
    )
    .bind(id)
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({"versions":rows.iter().map(|r|json!({"revision":r.get::<i64,_>("revision"),"createdAt":r.get::<chrono::DateTime<chrono::Utc>,_>("created_at"),"author":r.get::<String,_>("author")})).collect::<Vec<_>>()}),
    ))
}
async fn version(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((id, version)): Path<(String, i64)>,
) -> ApiResult<Json<Value>> {
    crate::document_access::editor(&s, &h, &id).await?;
    let table = if crate::document_history::managed(&id) {
        "document_history"
    } else {
        "site_versions"
    };
    let revision_column = if crate::document_history::managed(&id) {
        "last_revision"
    } else {
        "revision"
    };
    let row=sqlx::query(&format!("SELECT definition,{revision_column} AS saved_revision FROM {table} WHERE site_id=$1 AND revision=$2")).bind(&id).bind(version).fetch_optional(&s.pool).await?.ok_or_else(missing)?;
    Ok(Json(
        json!({"site":row.get::<Value,_>("definition"),"revision":version,"savedRevision":row.get::<i64,_>("saved_revision")}),
    ))
}
pub(crate) fn normalised(value: &Value) -> ApiResult<Value> {
    serde_json::to_value(validate(value.clone())?).map_err(|_| bad("Invalid document"))
}
pub(crate) fn equivalent(a: &Value, b: &Value) -> bool {
    match (normalised(a), normalised(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Restore {
    revision: i64,
    from_revision: i64,
    #[serde(default)]
    from_version_revision: Option<i64>,
}
async fn restore(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Restore>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    crate::workspace_interface::access(&s, &h, &id).await?;
    let actor = crate::document_access::editor(&s, &h, &id).await?;
    if !crate::document_history::managed(&id) {
        let value: Value = sqlx::query_scalar(
            "SELECT definition FROM site_versions WHERE site_id=$1 AND revision=$2",
        )
        .bind(&id)
        .bind(input.from_revision)
        .fetch_optional(&s.pool)
        .await?
        .ok_or_else(missing)?;
        return save(
            State(s),
            h,
            Path(id),
            ApiJson(Save {
                revision: input.revision,
                definition: value,
            }),
        )
        .await;
    }
    let mut tx = s.pool.begin().await?;
    let previous = sqlx::query("SELECT draft,revision FROM site_projects WHERE id=$1 FOR UPDATE")
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(missing)?;
    if previous.get::<i64, _>("revision") != input.revision {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "The document changed. Reload before restoring a version.".into(),
        ));
    }
    let historical = sqlx::query(
        "SELECT definition,last_revision FROM document_history WHERE site_id=$1 AND revision=$2",
    )
    .bind(&id)
    .bind(input.from_revision)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    if input
        .from_version_revision
        .is_some_and(|revision| revision != historical.get::<i64, _>("last_revision"))
    {
        return Err(ApiError(StatusCode::CONFLICT,"This version changed while you were previewing it. Refresh history and preview it again.".into()));
    }
    let value: Value = historical.get("definition");
    let d = validate(value.clone())?;
    require(d.id == id, "Document identity cannot change")?;
    preserve_versions(&previous.get::<Value, _>("draft"), &d)?;
    let restored = value;
    check_media(&mut tx, &d, &actor).await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$2,revision=revision+1,updated_at=now(),history_revision=$3,history_restored=true WHERE id=$1 RETURNING id,draft,revision,published_revision").bind(&id).bind(&restored).bind(input.from_revision).fetch_one(&mut *tx).await?;
    let public = snapshot(
        &mut tx,
        &id,
        row.get("revision"),
        &restored,
        actor.account_id,
    )
    .await?;
    let mut saved = scoped_record(row, &actor.role)?;
    if public {
        saved["publishedRevision"] = saved["revision"].clone();
    }
    tx.commit().await?;
    Ok(Json(saved))
}

async fn unpublish(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    require(
        id != "main" && id != crate::workspace_interface::ID,
        "The primary website and builder interface cannot be unpublished",
    )?;
    let mut tx = s.pool.begin().await?;
    let result=sqlx::query("UPDATE site_projects SET published=NULL,published_revision=NULL WHERE id=$1 AND revision=$2").bind(&id).bind(input.revision).execute(&mut *tx).await?;
    if result.rows_affected() == 0 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Site changed; reload before unpublishing".into(),
        ));
    }
    sqlx::query("UPDATE document_access SET visibility='restricted' WHERE site_id=$1")
        .bind(&id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
async fn delete_site(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiQuery(input): ApiQuery<Revision>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    auth(&s, &h).await?;
    require(
        id != "main" && id != crate::workspace_interface::ID,
        "The primary website and builder interface cannot be deleted",
    )?;
    let result =
        sqlx::query("DELETE FROM site_projects WHERE id=$1 AND revision=$2 AND published IS NULL")
            .bind(id)
            .bind(input.revision)
            .execute(&s.pool)
            .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Restrict access in Share and reload before deleting this document".into(),
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wrapping_settings_round_trip_and_reject_unknown_modes() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        let mut doc = cases[0]["site"].clone();
        doc["pages"][0]["blocks"][0]["settings"]["textFlow"] = json!(true);
        doc["pages"][0]["blocks"][0]["settings"]["textWrap"] = json!("right");
        let parsed = validate(doc.clone()).unwrap();
        let saved = serde_json::to_value(parsed).unwrap();
        assert_eq!(
            saved["pages"][0]["blocks"][0]["settings"]["textWrap"],
            "right"
        );
        doc["pages"][0]["blocks"][0]["settings"]["textWrap"] = json!("invalid");
        assert!(validate(doc).is_err());
    }

    #[test]
    fn mailing_signup_requires_a_rendered_component_not_an_unused_library_version() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        let mut d = validate(cases[0]["site"].clone()).unwrap();
        let id = Uuid::new_v4();
        d.snippets[0].versions[0].root.kind = "mailing-list".into();
        d.snippets[0].versions[0].root.settings.mailing_list_id = Some(id);
        assert!(mailing_reachable(&d, id));
        let instance = d.pages[0].blocks.remove(0);
        assert!(!mailing_reachable(&d, id));
        d.templates.push(Template {
            id: "updates".into(),
            name: "Updates".into(),
            footer_style: None,
            navigation_style: "inherit".into(),
            composition: "stack".into(),
            navigation: vec![],
            blocks: vec![instance],
        });
        assert!(!mailing_reachable(&d, id));
        d.pages[0].template_id = "updates".into();
        assert!(mailing_reachable(&d, id));
        assert!(!mailing_reachable(&d, Uuid::new_v4()));
    }
    #[test]
    fn page_format_graphs_and_stable_links_validate_as_document_contracts() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        let mut doc = cases[0]["site"].clone();
        let base = doc["pages"][0]["id"].clone();
        let mut copy = doc["pages"][0].clone();
        copy["id"] = json!("second");
        copy["path"] = json!("/second");
        copy["formatLink"] = json!({"parentId":base,"map":{},"fragments":[]});
        doc["pages"].as_array_mut().unwrap().push(copy);
        assert!(validate(doc.clone()).is_ok());
        let mut bad = doc.clone();
        bad["pages"][0]["formatLink"] = json!({"parentId":"second","map":{},"fragments":[]});
        assert!(validate(bad).is_err());
        let mut bad = doc.clone();
        bad["pages"][1]["formatLink"]["parentId"] = json!("missing");
        assert!(validate(bad).is_err());
        let mut linked = doc.clone();
        linked["pages"][0]["blocks"][0]["settings"]["pageId"] = json!("second");
        assert!(validate(linked.clone()).is_ok());
        linked["pages"][0]["blocks"][0]["settings"]["pageId"] = json!("missing");
        assert!(validate(linked).is_err());
    }
    #[test]
    fn object_modifiers_keep_view_sources_separate_and_validate_targets() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        let mut doc = cases[0]["site"].clone();
        let id = doc["pages"][0]["id"].clone();
        let s = &mut doc["pages"][0]["blocks"][0]["settings"];
        s["clickable"] = json!(true);
        s["linkPageId"] = id;
        s["linkHref"] = json!("/");
        s["textStyle"] = json!("heading");
        assert!(validate(doc.clone()).is_ok());
        let mut bad = doc.clone();
        bad["pages"][0]["blocks"][0]["settings"]["linkHref"] = json!("javascript:alert(1)");
        assert!(validate(bad).is_err());
        let mut bad = doc.clone();
        bad["pages"][0]["blocks"][0]["settings"]["linkPageId"] = json!("missing");
        assert!(validate(bad).is_err());
        doc["pages"][0]["blocks"][0]["settings"]["textStyle"] = json!("unknown");
        assert!(validate(doc).is_err());
    }
    #[test]
    fn resized_objects_validate_portable_dimensions() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        let mut doc = cases[0]["site"].clone();
        doc["pages"][0]["blocks"][0]["settings"]["sizing"] =
            json!({"width":50,"height":240,"offset":25});
        assert!(validate(doc.clone()).is_ok());
        let mut bad = doc.clone();
        bad["pages"][0]["blocks"][0]["settings"]["sizing"]["width"] = json!(90);
        assert!(validate(bad).is_err());
        doc["pages"][0]["blocks"][0]["settings"]["sizing"]["height"] = json!(1);
        assert!(validate(doc).is_err());
    }
    #[test]
    fn capability_contract_fixtures() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        for case in cases {
            assert_eq!(
                validate(case["site"].clone()).is_ok(),
                case["valid"].as_bool().unwrap(),
                "{}",
                case["name"]
            );
        }
    }
    #[test]
    fn obsolete_page_links_are_allowed_only_in_unused_immutable_snapshots() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        let mut doc = cases[0]["site"].clone();
        doc["snippets"][0]["versions"][0]["root"]["settings"]["pageId"] = json!("removed-page");
        let mut latest = doc["snippets"][0]["versions"][0].clone();
        latest["version"] = json!(2);
        latest["root"]["settings"]
            .as_object_mut()
            .unwrap()
            .remove("pageId");
        doc["snippets"][0]["versions"]
            .as_array_mut()
            .unwrap()
            .push(latest);
        doc["pages"][0]["blocks"][0]["settings"]["snippetVersion"] = json!(2);
        assert!(validate(doc.clone()).is_ok());
        let before = doc.clone();
        doc["pages"][0]["blocks"][0]["settings"]["snippetVersion"] = json!(1);
        assert!(validate(doc).is_err());
        let mut latest_invalid = before;
        latest_invalid["snippets"][0]["versions"][1]["root"]["settings"]["pageId"] =
            json!("removed-page");
        assert!(validate(latest_invalid).is_err());
    }
    #[test]
    fn unused_library_versions_stay_private_and_saved_versions_cannot_mutate() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../tests/fixtures/capability-sites.json"))
                .unwrap();
        let mut d = validate(cases[0]["site"].clone()).unwrap();
        let mut second = d.snippets[0].versions[0].clone();
        second.version = 2;
        second.root.text = "Private next version".into();
        d.snippets[0].versions.push(second);
        let before = serde_json::to_value(&d).unwrap();
        d.snippets[0].versions[0].root.text = "Tampered".into();
        assert!(preserve_versions(&before, &d).is_err());
        let mut d = validate(before).unwrap();
        prune_library(&mut d);
        assert_eq!(d.snippets[0].versions.len(), 1);
        assert!(
            !serde_json::to_string(&d)
                .unwrap()
                .contains("Private next version")
        );
        let url = "/api/media/00000000-0000-4000-8000-000000000001";
        d.snippets[0].versions[0].root.text = url.into();
        assert!(!contains_media_reference(&d, url));
        d.snippets[0].versions[0].root.image_url = Some(url.into());
        assert!(contains_media_reference(&d, url));
    }
    #[test]
    fn shared_site_contract_examples() {
        let original: Value = serde_json::from_str(include_str!("../default-site.json")).unwrap();
        let cases: Vec<Value> = serde_json::from_str(include_str!(
            "../../tests/fixtures/site-definition-cases.json"
        ))
        .unwrap();
        for case in cases {
            let mut site = original.clone();
            let path = case["path"].as_array().unwrap();
            if !path.is_empty() {
                let mut node = &mut site;
                for key in &path[..path.len() - 1] {
                    node = if let Some(k) = key.as_str() {
                        &mut node[k]
                    } else {
                        &mut node[key.as_u64().unwrap() as usize]
                    };
                }
                let key = path.last().unwrap().as_str().unwrap();
                if case["remove"] == true {
                    node.as_object_mut().unwrap().remove(key);
                } else {
                    node[key] = case["value"].clone();
                }
            }
            assert_eq!(
                validate(site).is_ok(),
                case["valid"].as_bool().unwrap(),
                "{}",
                case["name"]
            );
        }
    }
}

// Shared drafts use serializable property patches. Stable-ID/array guards prevent misapplied edits.
#[derive(Deserialize, Clone, PartialEq, Eq, Hash)]
#[serde(untagged)]
enum Segment {
    Key(String),
    Index(usize),
}
fn locate<'a>(value: &'a Value, path: &[Segment]) -> Option<&'a Value> {
    let mut node = value;
    for segment in path {
        node = match segment {
            Segment::Key(k) => node.as_object()?.get(k)?,
            Segment::Index(i) => node.as_array()?.get(*i)?,
        };
    }
    Some(node)
}
fn locate_mut<'a>(value: &'a mut Value, path: &[Segment]) -> Option<&'a mut Value> {
    let mut node = value;
    for segment in path {
        node = match segment {
            Segment::Key(k) => node.as_object_mut()?.get_mut(k)?,
            Segment::Index(i) => node.as_array_mut()?.get_mut(*i)?,
        };
    }
    Some(node)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Guard {
    path: Vec<Segment>,
    mode: String,
    value: Value,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edit {
    path: Vec<Segment>,
    before: Value,
    after: Value,
    existed: bool,
    remove: bool,
    guards: Vec<Guard>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edits {
    revision: i64,
    edits: Vec<Edit>,
}
fn patch(mut current: Value, input: &Edits) -> ApiResult<Value> {
    require(
        input.revision > 0 && !input.edits.is_empty() && input.edits.len() <= 200,
        "Use 1–200 property edits; larger replacements need a manual save",
    )?;
    let conflict = || {
        ApiError(StatusCode::CONFLICT,"A collaborator changed a field or region you are editing. Your local changes were not saved; reload or export them before reconciling.".into())
    };
    let mut paths = HashSet::new();
    for op in &input.edits {
        require(
            !op.path.is_empty()
                && op.path.len() <= 30
                && op.guards.len() <= 30
                && paths.insert(op.path.clone()),
            "Invalid or duplicate edit path",
        )?;
        require(
            matches!(op.path.first(),Some(Segment::Key(k)) if ["schemaVersion","snippets","name","description","footer","theme","navigation","pages","templates","collections"].contains(&k.as_str())),
            "Site identity cannot be edited",
        )?;
        let mut prefix = Vec::new();
        for segment in &op.path {
            if let Segment::Index(index) = segment {
                require(
                    op.guards
                        .iter()
                        .any(|g| g.path == prefix && g.mode == "length"),
                    "Array edits need a length guard",
                )?;
                let mut identity = prefix.clone();
                identity.push(Segment::Index(*index));
                if locate(&current, &identity)
                    .and_then(Value::as_object)
                    .and_then(|o| o.get("id"))
                    .and_then(Value::as_str)
                    .is_some()
                {
                    identity.push(Segment::Key("id".into()));
                }
                require(
                    op.guards
                        .iter()
                        .any(|g| g.path == identity && g.mode == "value"),
                    "Array edits need a region identity guard",
                )?;
            }
            prefix.push(segment.clone());
        }
        for guard in &op.guards {
            require(guard.path.len() <= 30, "Invalid edit guard")?;
            let value = locate(&current, &guard.path).ok_or_else(conflict)?;
            let matches = match guard.mode.as_str() {
                "value" => value == &guard.value,
                "length" => value
                    .as_array()
                    .is_some_and(|a| guard.value.as_u64() == Some(a.len() as u64)),
                _ => return Err(bad("Invalid guard mode")),
            };
            if !matches {
                return Err(conflict());
            }
        }
    }
    for op in &input.edits {
        let value = locate(&current, &op.path);
        if (op.remove && value.is_none()) || (!op.remove && value == Some(&op.after)) {
            continue;
        }
        if value.is_some() != op.existed || (op.existed && value != Some(&op.before)) {
            return Err(conflict());
        }
        let (last, parent) = op.path.split_last().ok_or_else(|| bad("Invalid path"))?;
        let node = locate_mut(&mut current, parent).ok_or_else(conflict)?;
        match last {
            Segment::Key(k) => {
                let object = node.as_object_mut().ok_or_else(conflict)?;
                if op.remove {
                    object.remove(k);
                } else {
                    object.insert(k.clone(), op.after.clone());
                }
            }
            Segment::Index(i) => {
                let array = node.as_array_mut().ok_or_else(conflict)?;
                if op.remove || *i >= array.len() {
                    return Err(bad(
                        "Replace an array as one guarded operation when changing its length",
                    ));
                }
                array[*i] = op.after.clone();
            }
        }
    }
    Ok(current)
}
#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Since {
    revision: Option<i64>,
}
async fn collaboration(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiQuery(input): ApiQuery<Since>,
) -> ApiResult<Json<Value>> {
    crate::workspace_interface::access(&s, &h, &id).await?;
    let actor = document_access::require(&s, &h, &id, false).await?;
    let row =
        sqlx::query("SELECT id,draft,revision,published_revision FROM site_projects WHERE id=$1")
            .bind(&id)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(missing)?;
    let revision: i64 = row.get("revision");
    let record = if input.revision == Some(revision) {
        Value::Null
    } else {
        scoped_record(row, &actor.role)?
    };
    let peers=sqlx::query("SELECT coalesce(accounts.display_name,'Owner') AS name,coalesce(accounts.role,'owner') AS role,site_presence.label FROM site_presence JOIN sessions ON sessions.token_hash=site_presence.session_hash LEFT JOIN accounts ON accounts.id=sessions.account_id WHERE site_presence.site_id=$1 AND site_presence.session_hash<>$2 AND site_presence.seen_at>now()-interval '30 seconds' AND sessions.expires_at>now() AND (accounts.id IS NULL OR accounts.active)").bind(id).bind(actor.digest).fetch_all(&s.pool).await?;
    Ok(Json(
        json!({"revision":revision,"record":record,"peers":peers.iter().map(|p|json!({"name":p.get::<String,_>("name"),"role":p.get::<String,_>("role"),"label":p.get::<String,_>("label")})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Presence {
    label: String,
}
async fn presence(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Presence>,
) -> ApiResult<StatusCode> {
    origin(&s, &h)?;
    let actor = accounts::actor(&s, &h).await?;
    crate::workspace_interface::access(&s, &h, &id).await?;
    require(text(&input.label, 0, 180), "Invalid presence label")?;
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM site_projects WHERE id=$1)")
        .bind(&id)
        .fetch_one(&s.pool)
        .await?;
    if !exists {
        return Err(missing());
    }
    sqlx::query("DELETE FROM site_presence WHERE seen_at<now()-interval '2 minutes'")
        .execute(&s.pool)
        .await?;
    sqlx::query("INSERT INTO site_presence(site_id,session_hash,label) VALUES($1,$2,$3) ON CONFLICT(site_id,session_hash) DO UPDATE SET label=excluded.label,seen_at=now()").bind(id).bind(actor.digest).bind(input.label).execute(&s.pool).await?;
    Ok(StatusCode::NO_CONTENT)
}
async fn collaborate(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<Edits>,
) -> ApiResult<Json<Value>> {
    origin(&s, &h)?;
    let actor = crate::document_access::editor(&s, &h, &id).await?;
    crate::workspace_interface::access(&s, &h, &id).await?;
    let mut tx = s.pool.begin().await?;
    let row = sqlx::query(
        "SELECT id,draft,revision,published_revision FROM site_projects WHERE id=$1 FOR UPDATE",
    )
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(missing)?;
    let old = serde_json::to_value(validate(row.get("draft"))?)
        .map_err(|_| bad("Invalid shared draft"))?;
    let revision: i64 = row.get("revision");
    require(input.revision <= revision, "Unknown future revision")?;
    let next = patch(old.clone(), &input)?;
    if next == old {
        return Ok(Json(scoped_record(row, &actor.role)?));
    }
    let definition = validate(next.clone())?;
    require(definition.id == id, "Site identity cannot change")?;
    preserve_versions(&row.get::<Value, _>("draft"), &definition)?;
    check_media(&mut tx, &definition, &actor).await?;
    let row=sqlx::query("UPDATE site_projects SET draft=$2,revision=revision+1,updated_at=now() WHERE id=$1 RETURNING id,draft,revision,published_revision").bind(&id).bind(&next).fetch_one(&mut *tx).await?;
    commit_document(tx, row, &actor).await
}

pub(crate) fn validate_document(value: Value) -> ApiResult<()> {
    validate(value)?;
    Ok(())
}

fn visible_definition(value: Value) -> ApiResult<Value> {
    let mut d = validate(value)?;
    prune_private(&mut d);
    serde_json::to_value(d).map_err(|_| bad("Invalid document"))
}
fn prune_private(d: &mut Definition) {
    for c in &mut d.collections {
        c.items.retain(|i| i.status == "published");
    }
    prune_library(d);
}
pub(crate) async fn sync_public(tx: &mut sqlx::PgConnection, id: &str) -> ApiResult<()> {
    let value: Value = sqlx::query_scalar("SELECT draft FROM site_projects WHERE id=$1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let public = visible_definition(value)?;
    sqlx::query("UPDATE site_projects SET published=$2,published_revision=revision WHERE id=$1")
        .bind(id)
        .bind(public)
        .execute(&mut *tx)
        .await?;
    Ok(())
}
