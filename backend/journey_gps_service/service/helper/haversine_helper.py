import math
from typing import Optional


EARTH_RADIUS_KM = 6371.0


def haversine_distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Calculate great-circle distance in kilometers between two WGS84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(EARTH_RADIUS_KM * c, 3)


def estimate_dead_reckoning_distance_km(
    last_distance_km: float,
    last_speed_kmh: float,
    elapsed_hours: float,
) -> float:
    """Estimate remaining distance during GPS blackout using last known speed and elapsed time."""
    traveled_km = max(0.0, last_speed_kmh) * max(0.0, elapsed_hours)
    return round(max(0.0, last_distance_km - traveled_km), 3)


def compute_eta_mins(distance_km: float, speed_kmh: float) -> Optional[float]:
    """Compute ETA in minutes; returns None when train is stationary (speedKmh <= 0)."""
    if speed_kmh <= 0.0:
        return None
    return round((max(0.0, distance_km) / speed_kmh) * 60.0, 2)
