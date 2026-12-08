//! Lanczos3-Verkleinerung über `fast_image_resize` (SIMD, mehrkernig).
//!
//! `image`s eigene Lanczos3-Skalierung läuft auf einem Kern ohne SIMD
//! und war beim Dekodieren eines 7-Megapixel-JPEGs auf 2560 Pixel Kante
//! mit über einer Sekunde der größte Einzelposten (siehe `DECISIONS.md`
//! ADR-0083). Filter und Zielmaße bleiben dieselben; nur die
//! Implementierung wechselt.

use fast_image_resize::{IntoImageView, IntoImageViewMut, Resizer};
use image::{DynamicImage, ImageBuffer, Rgb};

/// Zielmaße wie `image::DynamicImage::resize(edge, edge, _)`: das
/// Seitenverhältnis bleibt, die lange Kante wird `edge`.
pub(crate) fn fit_dimensions(width: u32, height: u32, edge: u32) -> (u32, u32) {
    let ratio = f64::min(
        f64::from(edge) / f64::from(width),
        f64::from(edge) / f64::from(height),
    );
    let w = (f64::from(width) * ratio).round().max(1.0) as u32;
    let h = (f64::from(height) * ratio).round().max(1.0) as u32;
    (w, h)
}

fn lanczos3<S: IntoImageView, D: IntoImageViewMut>(src: &S, dst: &mut D) -> bool {
    Resizer::new().resize(src, dst, None).is_ok()
}

/// Verkleinert so, dass die lange Kante `edge` ist. Pixeltypen, die
/// `fast_image_resize` nicht kennt, gehen an `image` zurück.
pub(crate) fn dynamic_to_edge(image: &DynamicImage, edge: u32) -> DynamicImage {
    let (w, h) = fit_dimensions(image.width(), image.height(), edge);
    let mut out = DynamicImage::new(w, h, image.color());
    if lanczos3(image, &mut out) {
        out
    } else {
        image.resize(edge, edge, image::imageops::FilterType::Lanczos3)
    }
}

/// Lanczos3 für einen 16-Bit-RGB-Puffer auf feste Maße.
pub(crate) fn rgb16(
    src: &ImageBuffer<Rgb<u16>, Vec<u16>>,
    width: u32,
    height: u32,
) -> ImageBuffer<Rgb<u16>, Vec<u16>> {
    let mut out = ImageBuffer::new(width, height);
    if lanczos3(src, &mut out) {
        out
    } else {
        image::imageops::resize(src, width, height, image::imageops::FilterType::Lanczos3)
    }
}

/// Lanczos3 für einen linearen `f32`-RGB-Puffer auf feste Maße.
pub(crate) fn rgb_f32(
    src: &ImageBuffer<Rgb<f32>, Vec<f32>>,
    width: u32,
    height: u32,
) -> ImageBuffer<Rgb<f32>, Vec<f32>> {
    let mut out = ImageBuffer::new(width, height);
    if lanczos3(src, &mut out) {
        out
    } else {
        image::imageops::resize(src, width, height, image::imageops::FilterType::Lanczos3)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gradient(w: u32, h: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(ImageBuffer::from_fn(w, h, |x, y| {
            Rgb([
                (x * 255 / w) as u8,
                (y * 255 / h) as u8,
                ((x * 7 + y * 3) % 256) as u8,
            ])
        }))
    }

    #[test]
    fn dimensions_match_image_crate() {
        for (w, h, e) in [
            (1980, 3520, 2560),
            (4000, 3000, 1280),
            (3, 1000, 100),
            (1000, 1000, 333),
        ] {
            let reference =
                DynamicImage::new_rgb8(w, h).resize(e, e, image::imageops::FilterType::Nearest);
            assert_eq!(
                fit_dimensions(w, h, e),
                (reference.width(), reference.height()),
                "{w}x{h} → {e}"
            );
        }
    }

    #[test]
    fn result_close_to_image_crate_lanczos3() {
        let src = gradient(400, 300);
        let ours = dynamic_to_edge(&src, 160).to_rgb8();
        let theirs = src
            .resize(160, 160, image::imageops::FilterType::Lanczos3)
            .to_rgb8();
        assert_eq!(ours.dimensions(), theirs.dimensions());
        // Gleicher Filter, andere Arithmetik (Festkomma, Randbehandlung):
        // kleine Abweichungen, die größten an den harten 255→0-Sprüngen
        // des Testmusters.
        let diffs: Vec<u8> = ours
            .as_raw()
            .iter()
            .zip(theirs.as_raw())
            .map(|(a, b)| a.abs_diff(*b))
            .collect();
        let max_diff = diffs.iter().copied().max().unwrap_or(0);
        let mean = diffs.iter().map(|&d| f64::from(d)).sum::<f64>() / diffs.len() as f64;
        assert!(max_diff <= 8, "größte Abweichung {max_diff}");
        assert!(mean < 0.5, "mittlere Abweichung {mean}");
    }
}
