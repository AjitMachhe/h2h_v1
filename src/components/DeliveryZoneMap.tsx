import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  MapPin,
  Navigation,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

// Fix default Leaflet marker icons in Vite bundlers
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export interface DeliveryZoneRecord {
  id: string;
  outlet_id: string;
  zone_name: string;
  radius_km: number;
  min_order_amount: number;
  delivery_fee: number;
  free_delivery_above: number | null;
  is_active: boolean;
  created_at?: string;
}

interface DeliveryZoneMapProps {
  outletId: string;
  outletName: string;
  latitude: number | null;
  longitude: number | null;
  defaultRadiusKm: number;
  onCoordinatesChange: (lat: number, lng: number) => void;
  onDefaultRadiusChange: (radiusKm: number) => void;
}

const DEFAULT_LAT = 16.705; // Kolhapur default center if kitchen GPS not yet set
const DEFAULT_LNG = 74.2433;

export const DeliveryZoneMap: React.FC<DeliveryZoneMapProps> = ({
  outletId,
  outletName,
  latitude,
  longitude,
  defaultRadiusKm,
  onCoordinatesChange,
  onDefaultRadiusChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  const effectiveLat = latitude ?? DEFAULT_LAT;
  const effectiveLng = longitude ?? DEFAULT_LNG;

  const [zones, setZones] = useState<DeliveryZoneRecord[]>([]);
  const [loadingZones, setLoadingZones] = useState(true);

  // Active zone editor state
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [zoneName, setZoneName] = useState('Primary Delivery Zone');
  const [radiusKm, setRadiusKm] = useState<number>(defaultRadiusKm || 8);
  const [minOrderAmount, setMinOrderAmount] = useState<number>(149);
  const [deliveryFee, setDeliveryFee] = useState<number>(30);
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState<string>('499');
  const [savingZone, setSavingZone] = useState(false);
  const [zoneFeedback, setZoneFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const milesBadge = (radiusKm * 0.621371).toFixed(1);

  const loadDeliveryZones = async () => {
    setLoadingZones(true);
    const { data, error } = await supabase
      .from('delivery_zones')
      .select('*')
      .eq('outlet_id', outletId)
      .order('radius_km', { ascending: true });

    if (!error && data) {
      const list = data as DeliveryZoneRecord[];
      setZones(list);
      if (list.length > 0 && !editingZoneId) {
        const primary = list[0];
        setEditingZoneId(primary.id);
        setZoneName(primary.zone_name);
        setRadiusKm(Number(primary.radius_km) || 8);
        setMinOrderAmount(Number(primary.min_order_amount) || 0);
        setDeliveryFee(Number(primary.delivery_fee) || 0);
        setFreeDeliveryAbove(
          primary.free_delivery_above !== null && primary.free_delivery_above !== undefined
            ? String(primary.free_delivery_above)
            : ''
        );
      }
    }
    setLoadingZones(false);
  };

  useEffect(() => {
    setEditingZoneId(null);
    loadDeliveryZones();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId]);

  useEffect(() => {
    if (defaultRadiusKm && zones.length === 0) {
      setRadiusKm(defaultRadiusKm);
    }
  }, [defaultRadiusKm, zones.length]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [effectiveLat, effectiveLng],
      zoom: 13,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([effectiveLat, effectiveLng], {
      draggable: true,
      title: `${outletName} Kitchen Location`,
    }).addTo(map);

    marker
      .bindPopup(`<strong>${outletName}</strong><br/>Drag pin or click map to set kitchen`)
      .openPopup();

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onCoordinatesChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      marker.setLatLng([nextLat, nextLng]);
      onCoordinatesChange(nextLat, nextLng);
    });

    const circle = L.circle([effectiveLat, effectiveLng], {
      radius: radiusKm * 1000,
      color: '#ea580c',
      fillColor: '#f97316',
      fillOpacity: 0.16,
      weight: 2,
    }).addTo(map);

    mapInstanceRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync marker & circle when coordinates or radius change
  useEffect(() => {
    const map = mapInstanceRef.current;
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!map || !marker || !circle) return;

    marker.setLatLng([effectiveLat, effectiveLng]);
    circle.setLatLng([effectiveLat, effectiveLng]);
    circle.setRadius(Math.max(1, Math.min(50, radiusKm)) * 1000);
    map.panTo([effectiveLat, effectiveLng]);
  }, [effectiveLat, effectiveLng, radiusKm]);

  const handleUseMyGps = () => {
    setZoneFeedback(null);
    if (!navigator.geolocation) {
      setZoneFeedback({ type: 'error', text: 'Geolocation is not supported by your browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onCoordinatesChange(lat, lng);
        mapInstanceRef.current?.setView([lat, lng], 14);
        setZoneFeedback({ type: 'success', text: `Kitchen pin updated to GPS (${lat},${lng}).` });
      },
      (err) => {
        setZoneFeedback({ type: 'error', text: `GPS error: ${err.message}` });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleNewZoneDraft = () => {
    setEditingZoneId(null);
    setZoneName(`Zone ${zones.length + 1} (Up to${Math.min(50, radiusKm + 3)} km)`);
    setRadiusKm(Math.min(50, radiusKm + 3));
    setMinOrderAmount(249);
    setDeliveryFee(50);
    setFreeDeliveryAbove('799');
    setZoneFeedback(null);
  };

  const handleSelectZoneForEdit = (z: DeliveryZoneRecord) => {
    setEditingZoneId(z.id);
    setZoneName(z.zone_name);
    setRadiusKm(Number(z.radius_km));
    setMinOrderAmount(Number(z.min_order_amount));
    setDeliveryFee(Number(z.delivery_fee));
    setFreeDeliveryAbove(
      z.free_delivery_above !== null && z.free_delivery_above !== undefined
        ? String(z.free_delivery_above)
        : ''
    );
    setZoneFeedback(null);
  };

  const handleSaveZone = async () => {
    if (!outletId || !zoneName.trim()) return;
    setSavingZone(true);
    setZoneFeedback(null);

    await supabase
      .from('outlets')
      .update({
        latitude: effectiveLat,
        longitude: effectiveLng,
      })
      .eq('id', outletId);

    const maxKnownRadius = Math.max(
      radiusKm,
      ...zones.map((z) => Number(z.radius_km) || 0)
    );
    await supabase
      .from('outlet_settings')
      .update({
        max_delivery_radius_km: maxKnownRadius,
      })
      .eq('outlet_id', outletId);
    onDefaultRadiusChange(maxKnownRadius);

    const payload = {
      outlet_id: outletId,
      zone_name: zoneName.trim(),
      radius_km: Math.max(1, Math.min(50, Number(radiusKm) || 8)),
      min_order_amount: Math.max(0, Number(minOrderAmount) || 0),
      delivery_fee: Math.max(0, Number(deliveryFee) || 0),
      free_delivery_above:
        freeDeliveryAbove.trim() !== '' ? Math.max(0, Number(freeDeliveryAbove)) : null,
      is_active: true,
    };

    if (editingZoneId) {
      const { error } = await supabase
        .from('delivery_zones')
        .update(payload)
        .eq('id', editingZoneId);

      if (error) {
        setZoneFeedback({ type: 'error', text: error.message });
        setSavingZone(false);
        return;
      }
      setZoneFeedback({ type: 'success', text: `Updated delivery zone "${payload.zone_name}".` });
    } else {
      const { data, error } = await supabase
        .from('delivery_zones')
        .insert(payload)
        .select('id')
        .single();

      if (error) {
        setZoneFeedback({ type: 'error', text: error.message });
        setSavingZone(false);
        return;
      }
      if (data?.id) setEditingZoneId(data.id);
      setZoneFeedback({ type: 'success', text: `Created delivery zone "${payload.zone_name}".` });
    }

    await loadDeliveryZones();
    setSavingZone(false);
  };

  const handleDeleteZone = async (id: string) => {
    const { error } = await supabase.from('delivery_zones').delete().eq('id', id);
    if (!error) {
      if (editingZoneId === id) {
        setEditingZoneId(null);
      }
      await loadDeliveryZones();
    }
  };

  return (
    <div className="space-y-5">
      {/* Map Controls Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-mono font-semibold text-slate-800">
            <MapPin className="h-3.5 w-3.5 text-orange-600" />
            Lat: {effectiveLat.toFixed(5)}, Lng: {effectiveLng.toFixed(5)}
          </span>
          <span className="rounded-lg bg-orange-50 px-2.5 py-1 font-bold text-orange-700">
            Radius: {radiusKm} km ({milesBadge} mi)
          </span>
        </div>

        <button
          type="button"
          onClick={handleUseMyGps}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-2xs hover:bg-slate-50"
        >
          <Navigation className="h-3.5 w-3.5 text-orange-600" />
          Use My GPS
        </button>
      </div>

      {/* Interactive Leaflet Map Canvas */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 shadow-2xs">
        <div ref={mapContainerRef} className="z-10 h-80 w-full" />
      </div>
      <p className="text-[11px] text-slate-500">
        Tip: Drag the blue kitchen marker or click anywhere on the map to pinpoint your exact kitchen entrance.
      </p>

      {/* Delivery Zone Configuration Form */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">
            {editingZoneId ? 'Edit Delivery Zone Rules' : 'New Delivery Zone Rules'}
          </h4>
          <button
            type="button"
            onClick={handleNewZoneDraft}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5 text-orange-600" />
            Add Another Tiered Zone
          </button>
        </div>

        {/* Radius Slider */}
        <div>
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>Delivery Radius Distance (1 km – 50 km)</span>
            <span className="rounded-md bg-orange-600 px-2 py-0.5 text-white">
              {radiusKm} km • {milesBadge} miles
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={50}
            step={1}
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="mt-2 w-full accent-orange-600"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Zone Name *</label>
            <input
              type="text"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder="e.g., Local 8km Zone"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Min Order Amount (₹)
            </label>
            <input
              type="number"
              min={0}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Delivery Fee (₹)
            </label>
            <input
              type="number"
              min={0}
              value={deliveryFee}
              onChange={(e) => setDeliveryFee(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Free Delivery Above (₹)
            </label>
            <input
              type="number"
              min={0}
              value={freeDeliveryAbove}
              onChange={(e) => setFreeDeliveryAbove(e.target.value)}
              placeholder="Optional (e.g. 499)"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>
        </div>

        {zoneFeedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              zoneFeedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {zoneFeedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            {zoneFeedback.text}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={savingZone}
            onClick={handleSaveZone}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {savingZone ? 'Saving Zone...' : 'Save Delivery Zone & Coordinates'}
          </button>
        </div>
      </div>

      {/* Saved Delivery Zones List */}
      {!loadingZones && zones.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Saved Delivery Zones ({zones.length})
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {zones.map((z) => (
              <div
                key={z.id}
                onClick={() => handleSelectZoneForEdit(z)}
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs transition ${
                  editingZoneId === z.id
                    ? 'border-orange-500 bg-orange-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {z.zone_name} ({z.radius_km} km / {(Number(z.radius_km) * 0.621371).toFixed(1)} mi)
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    Min Order: ₹{z.min_order_amount} • Fee: ₹{z.delivery_fee}
                    {z.free_delivery_above ? ` • Free above ₹${z.free_delivery_above}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteZone(z.id);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  title="Delete Zone"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};