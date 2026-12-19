from typing import Optional
from urllib.parse import quote
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from journey_gps_service.config.app_config import AppConfig, get_config
from journey_gps_service.controller.trip_controller import extract_user_id, get_trip_service
from journey_gps_service.exception.custom_exception import TripException
from journey_gps_service.service.interfaces.i_trip_service import ITripService

router = APIRouter(prefix="/api/v1/cabs", tags=["Ride-Hailing Deep Links"])

_STATION_COORDS: dict[str, tuple[float, float]] = {
    "CSMT": (18.9398, 72.8355),
    "LTT": (19.0700, 72.8914),
    "DR": (19.0178, 72.8427),
    "TNA": (19.1860, 72.9756),
    "KYN": (19.2351, 73.1306),
    "PUNE": (18.5289, 73.8744),
    "BVQ": (16.9891, 74.4673),
    "SLI": (16.8544, 74.5815),
    "MRJ": (16.8270, 74.6458),
    "KOP": (16.7050, 74.2433),
    "BGM": (15.8497, 74.4977),
    "UBL": (15.3647, 75.1240),
    "NDLS": (28.6429, 77.2191),
    "SBC": (12.9784, 77.5716),
    "MAS": (13.0827, 80.2757),
    "HWH": (22.5839, 88.3426),
}


class CabPrefillReq(BaseModel):
    tripId: str = "active"
    dropoffAddress: Optional[str] = None
    exitGate: Optional[str] = None


def _build_cab_prefill(
    trip_id: str,
    pickup_station: str,
    station_code: str,
    dropoff_address: Optional[str],
    exit_gate: Optional[str],
) -> dict:
    lat, lon = _STATION_COORDS.get(station_code.upper(), (18.5289, 73.8744))
    gate = (exit_gate or "Main Exit").strip() or "Main Exit"
    dropoff = (dropoff_address or "").strip() or "City Center"
    pickup_label = f"{pickup_station} ({gate})"

    enc_pickup = quote(pickup_label, safe="")
    enc_dropoff = quote(dropoff, safe="")

    uber_link = (
        f"https://m.uber.com/ul/?action=setPickup"
        f"&pickup[latitude]={lat}&pickup[longitude]={lon}"
        f"&pickup[nickname]={enc_pickup}&dropoff[formatted_address]={enc_dropoff}"
    )
    ola_link = (
        f"https://book.olacabs.com/?lat={lat}&lng={lon}&drop_name={enc_dropoff}"
    )
    rapido_link = (
        f"https://www.rapido.bike/Home?pickup={enc_pickup}&drop={enc_dropoff}"
    )

    return {
        "tripId": trip_id,
        "pickupStationName": pickup_station,
        "pickupLat": lat,
        "pickupLon": lon,
        "dropoffAddress": dropoff,
        "exitGate": gate,
        "gate1Passed": True,
        "gate2Passed": True,
        "providers": [
            {
                "id": "uber",
                "name": "Uber",
                "subtitle": f"Pickup: {pickup_station} → {dropoff}",
                "deepLink": uber_link,
            },
            {
                "id": "ola",
                "name": "Ola Cabs",
                "subtitle": f"Pickup: {pickup_station} → {dropoff}",
                "deepLink": ola_link,
            },
            {
                "id": "rapido",
                "name": "Rapido",
                "subtitle": f"Quick Auto & Bike from {pickup_station}",
                "deepLink": rapido_link,
            },
        ],
    }


@router.post("/prefills")
def create_cab_prefill(
    body: CabPrefillReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> dict:
    user_id = extract_user_id(request, config)
    pickup_station = "Arrival Railway Station"
    station_code = "PUNE"
    resolved_trip_id = body.tripId or "active"

    try:
        if resolved_trip_id != "active":
            trip = trip_service.get_trip(user_id, resolved_trip_id)
        else:
            trips = trip_service.list_trips(user_id)
            trip = trips[0] if trips else None
        if trip is not None:
            resolved_trip_id = trip.tripId
            final_leg = trip.additionalLegs[-1] if trip.additionalLegs else (trip.leg2 or trip.leg1)
            pickup_station = final_leg.toStation
            station_code = final_leg.toCode
    except TripException:
        pass

    return _build_cab_prefill(
        trip_id=resolved_trip_id,
        pickup_station=pickup_station,
        station_code=station_code,
        dropoff_address=body.dropoffAddress,
        exit_gate=body.exitGate,
    )


@router.put("/prefills/{trip_id}")
def update_cab_prefill(
    trip_id: str,
    body: CabPrefillReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> dict:
    merged = body.model_copy(update={"tripId": trip_id})
    return create_cab_prefill(merged, request, config, trip_service)
