//! Timestamp parsing helpers.

use crate::{IngestError, RunSource};

const MILLIS_PER_SECOND: u64 = 1_000;
const SECONDS_PER_MINUTE: i64 = 60;
const SECONDS_PER_HOUR: i64 = 3_600;
const SECONDS_PER_DAY: i64 = 86_400;

pub(crate) fn parse_millis(source: RunSource, value: &str) -> Result<u64, IngestError> {
    let (date, rest) = value
        .split_once('T')
        .ok_or_else(|| parse_error(source, value))?;
    let (time, zone) = split_zone(rest).ok_or_else(|| parse_error(source, value))?;
    let mut date_parts = date.split('-');
    let year = parse_i64(source, value, date_parts.next())?;
    let month = parse_i64(source, value, date_parts.next())?;
    let day = parse_i64(source, value, date_parts.next())?;

    if date_parts.next().is_some() {
        return Err(parse_error(source, value));
    }

    let mut time_parts = time.split(':');
    let hour = parse_i64(source, value, time_parts.next())?;
    let minute = parse_i64(source, value, time_parts.next())?;
    let second_part = time_parts
        .next()
        .ok_or_else(|| parse_error(source, value))?;

    if time_parts.next().is_some() {
        return Err(parse_error(source, value));
    }

    let (second_text, fraction_text) = second_part
        .split_once('.')
        .map_or((second_part, None), |(second, fraction)| {
            (second, Some(fraction))
        });
    let second = second_text
        .parse::<i64>()
        .map_err(|_| parse_error(source, value))?;
    let millis = fraction_text.map_or(Ok(0), |fraction| {
        parse_fraction_millis(source, value, fraction)
    })?;
    let offset = parse_offset(source, value, zone)?;
    let days = days_from_civil(year, month, day);
    let seconds =
        days * SECONDS_PER_DAY + hour * SECONDS_PER_HOUR + minute * SECONDS_PER_MINUTE + second
            - offset;

    if seconds < 0 {
        return Err(parse_error(source, value));
    }

    let epoch_millis = u64::try_from(seconds)
        .map_err(|_| parse_error(source, value))?
        .saturating_mul(MILLIS_PER_SECOND)
        .saturating_add(millis);

    Ok(epoch_millis)
}

fn split_zone(value: &str) -> Option<(&str, &str)> {
    if let Some(time) = value.strip_suffix('Z') {
        return Some((time, "Z"));
    }

    let split = value.rfind(['+', '-'])?;
    Some(value.split_at(split))
}

fn parse_i64(source: RunSource, original: &str, value: Option<&str>) -> Result<i64, IngestError> {
    value
        .ok_or_else(|| parse_error(source, original))?
        .parse::<i64>()
        .map_err(|_| parse_error(source, original))
}

fn parse_fraction_millis(
    source: RunSource,
    original: &str,
    fraction: &str,
) -> Result<u64, IngestError> {
    if fraction.is_empty() || !fraction.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(parse_error(source, original));
    }

    let mut millis = 0_u64;
    let mut scale = 100_u64;

    for byte in fraction.bytes().take(3) {
        millis += u64::from(byte - b'0') * scale;
        scale /= 10;
    }

    Ok(millis)
}

fn parse_offset(source: RunSource, original: &str, zone: &str) -> Result<i64, IngestError> {
    if zone == "Z" {
        return Ok(0);
    }

    let sign = match zone.as_bytes().first().copied() {
        Some(b'+') => 1,
        Some(b'-') => -1,
        _ => return Err(parse_error(source, original)),
    };
    let offset = zone.get(1..).ok_or_else(|| parse_error(source, original))?;
    let (hour, minute) = offset
        .split_once(':')
        .ok_or_else(|| parse_error(source, original))?;
    let hour = hour
        .parse::<i64>()
        .map_err(|_| parse_error(source, original))?;
    let minute = minute
        .parse::<i64>()
        .map_err(|_| parse_error(source, original))?;

    Ok(sign * (hour * SECONDS_PER_HOUR + minute * SECONDS_PER_MINUTE))
}

fn parse_error(source: RunSource, value: &str) -> IngestError {
    IngestError::ParseError {
        source_kind: source,
        detail: format!("invalid timestamp `{value}`"),
    }
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = year - i64::from(month <= 2);
    let era = if year >= 0 { year } else { year - 399 } / 400;
    let yoe = year - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;

    era * 146_097 + doe - 719_468
}
