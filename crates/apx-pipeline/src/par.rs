//! Parallele Pixelabbildung in einen vorab belegten Puffer.
//!
//! Die CPU-Stufen schrieben ihr Ergebnis bisher als
//! `par_chunks_exact(..).flat_map_iter(..).collect()`. `flat_map_iter`
//! kennt die Ausgabelänge nicht; `rayon` sammelt dann Teilvektoren in
//! einer Liste und fügt sie am Ende zusammen. Bei 7 Megapixeln kostete
//! das rund 100 ms je Durchlauf, die direkte Schreibweise in einen
//! vorbelegten Puffer rund 10 ms — bei identischem Ergebnis (siehe
//! `DECISIONS.md` ADR-0084).

use rayon::prelude::*;

/// Bildet jede Gruppe von `IN` Eingabewerten auf `OUT` Ausgabewerte ab.
/// Ein unvollständiger Rest am Ende fällt weg — wie bei
/// `par_chunks_exact`.
pub(crate) fn map_groups<S, D, const IN: usize, const OUT: usize>(
    src: &[S],
    f: impl Fn(&[S]) -> [D; OUT] + Sync + Send,
) -> Vec<D>
where
    S: Sync,
    D: Send + Copy + Default,
{
    let mut out = vec![D::default(); (src.len() / IN) * OUT];
    out.par_chunks_exact_mut(OUT)
        .zip(src.par_chunks_exact(IN))
        .for_each(|(dst, group)| dst.copy_from_slice(&f(group)));
    out
}

/// Bildet jeden Index `0..count` auf `OUT` Ausgabewerte ab.
pub(crate) fn map_indices<D, const OUT: usize>(
    count: usize,
    f: impl Fn(usize) -> [D; OUT] + Sync + Send,
) -> Vec<D>
where
    D: Send + Copy + Default,
{
    let mut out = vec![D::default(); count * OUT];
    out.par_chunks_exact_mut(OUT)
        .enumerate()
        .for_each(|(index, dst)| dst.copy_from_slice(&f(index)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn map_groups_matches_flat_map_iter() {
        let src: Vec<f32> = (0..3001).map(|i| i as f32 * 0.25).collect();
        let expected: Vec<u8> = src
            .par_chunks_exact(3)
            .flat_map_iter(|p| [p[0] as u8, p[1] as u8, p[2] as u8, 255])
            .collect();
        let actual = map_groups::<_, _, 3, 4>(&src, |p| [p[0] as u8, p[1] as u8, p[2] as u8, 255]);
        assert_eq!(actual, expected);
        assert_eq!(actual.len(), 1000 * 4);
    }

    #[test]
    fn map_indices_keeps_order() {
        let actual = map_indices::<u32, 2>(5000, |i| [i as u32, (i * 2) as u32]);
        let expected: Vec<u32> = (0..5000u32).flat_map(|i| [i, i * 2]).collect();
        assert_eq!(actual, expected);
    }
}
