use path2draw::scene::order::{is_z, z_between};

fn between(below: Option<&str>, above: Option<&str>) -> Option<String> {
    let z = z_between(below.map(str::as_bytes), above.map(str::as_bytes))?;
    Some(String::from_utf8(z).unwrap())
}

/// The answers are those of `zBetween` of v0.0.40
#[test]
fn a_place_between_two() {
    for (below, above, z) in [
        (None, None, "V"),
        (Some("V"), None, "l"),
        (None, Some("V"), "G"),
        (Some("V"), Some("W"), "VV"),
        (Some("V"), Some("VV"), "VG"),
        (Some("V"), Some("V1"), "V0V"),
        (Some("z"), None, "zV"),
        (Some("zzz"), None, "zzzV"),
        (None, Some("1"), "0V"),
        (None, Some("001"), "000V"),
        (Some("a1"), Some("b"), "aW"),
        (Some("a"), Some("b1"), "b"),
    ] {
        assert_eq!(
            between(below, above).as_deref(),
            Some(z),
            "{below:?} {above:?}"
        );
    }
}

#[test]
fn there_is_always_a_place() {
    let mut above = "V".to_string();
    let mut below = "G".to_string();
    for i in 0..500 {
        let z = between(Some(&below), Some(&above)).unwrap();
        assert!(below < z && z < above && is_z(z.as_bytes()));
        *(if i % 3 == 0 { &mut below } else { &mut above }) = z;
    }
}

#[test]
fn what_is_no_place() {
    assert_eq!(between(Some("b"), Some("a")), None);
    assert_eq!(between(Some("a"), Some("a")), None);
    assert_eq!(between(Some("a0"), None), None);
    assert_eq!(between(None, Some("é")), None);
}
