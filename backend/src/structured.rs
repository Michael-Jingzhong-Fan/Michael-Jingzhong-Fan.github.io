//! Bounded content structures, sharing the normal media ownership/publication contracts.
use crate::*;
fn text(v: Option<&Value>, min: usize, max: usize) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| {
        !s.contains('\0') && s.trim().chars().count() >= min && s.chars().count() <= max
    })
}
fn image(v: &Value) -> bool {
    v.as_str().is_some_and(|s| {
        s.strip_prefix("/api/media/")
            .is_some_and(|id| Uuid::parse_str(id).is_ok_and(|u| u.to_string() == id))
    })
}
pub fn validate(kind: &str, value: &Value) -> bool {
    let Some(items) = value.as_array() else {
        return false;
    };
    if items.len() > if kind == "gallery" { 50 } else { 100 } {
        return false;
    }
    items.iter().all(|item| {
        let Some(o) = item.as_object() else {
            return false;
        };
        match kind {
            "ingredients" => {
                o.len() == 3
                    && o.keys()
                        .all(|k| ["quantity", "unit", "item"].contains(&k.as_str()))
                    && o.get("quantity").is_some_and(|v| {
                        v.is_null()
                            || v.as_f64()
                                .is_some_and(|n| n.is_finite() && (0.0..=1000000.0).contains(&n))
                    })
                    && text(o.get("unit"), 0, 30)
                    && text(o.get("item"), 1, 200)
            }
            "steps" => {
                o.keys()
                    .all(|k| ["text", "imageUrl", "seconds"].contains(&k.as_str()))
                    && text(o.get("text"), 1, 2000)
                    && o.get("imageUrl").is_none_or(image)
                    && o.get("seconds").is_none_or(|v| {
                        v.as_f64().is_some_and(|s| {
                            s.is_finite() && s.fract() == 0.0 && (0.0..=86400.0).contains(&s)
                        })
                    })
            }
            "gallery" => {
                o.len() == 2
                    && o.keys()
                        .all(|k| ["imageUrl", "caption"].contains(&k.as_str()))
                    && o.get("imageUrl").is_some_and(image)
                    && text(o.get("caption"), 0, 500)
            }
            _ => false,
        }
    })
}
pub fn assets<'a>(
    d: &crate::records::Definition,
    i: &'a crate::records::Input,
) -> Vec<(&'a str, &'static str)> {
    let mut out = vec![];
    for f in &d.fields {
        let Some(v) = i.values.get(&f.id) else {
            continue;
        };
        match f.r#type.as_str() {
            "image" | "audio" | "video" => {
                if let Some(s) = v.as_str().filter(|s| !s.is_empty()) {
                    out.push((
                        s,
                        match f.r#type.as_str() {
                            "audio" => "audio",
                            "video" => "video",
                            _ => "image",
                        },
                    ));
                }
            }
            "steps" | "gallery" => {
                if let Some(items) = v.as_array() {
                    for item in items {
                        if let Some(s) = item.get("imageUrl").and_then(Value::as_str) {
                            out.push((s, "image"));
                        }
                    }
                }
            }
            _ => {}
        }
    }
    out
}
