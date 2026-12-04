import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  MapPin,
  Package,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient.ts';
import { useToast } from '../context/ToastContext.tsx';
import type {
  InventoryBalance,
  LocationItem,
  OrderRecord,
  Unit,
} from '../types/lrms.ts';
import { formatDateTimeID } from '../utils/calculations.ts';
import { OrderStatusText } from './StatusText.tsx';

interface MasterSnapshot {
  units: Unit[];
  locations: LocationItem[];
}

export function AdminGallonQuickOrderView({
  onSelectOrder,
  onOpenInventory,
}: {
  onSelectOrder: (orderId: string) => void;
  onOpenInventory?: () => void;
}) {
  const { showToast } = useToast();

  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [balances, setBalances] = useState<InventoryBalance[]>([]);
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<OrderRecord | null>(null);

  // 4 input utama sesuai kebutuhan admin
  const [locationId, setLocationId] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [takenQty, setTakenQty] = useState(1);
  const [emptyReturnedQty, setEmptyReturnedQty] = useState(1);

  // Kontrol penyelesaian & gudang sumber stok
  const [completeImmediately, setCompleteImmediately] = useState(true);
  const [invLocationId, setInvLocationId] = useState('');
  const [notes, setNotes] = useState('');

  const activeBalances = useMemo(
    () => balances.filter((b) => b.is_active !== false),
    [balances]
  );

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === locationId) || null,
    [locations, locationId]
  );

  const selectedBalance = useMemo(
    () => activeBalances.find((b) => b.location_id === invLocationId) || null,
    [activeBalances, invLocationId]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [master, inv, ord] = await Promise.all([
        apiRequest<MasterSnapshot>('/master'),
        apiRequest<{ balances: InventoryBalance[] }>('/inventory/overview'),
        apiRequest<{ items: OrderRecord[] }>('/orders?serviceType=galon&page=1&pageSize=12'),
      ]);

      const activeLocs = master.locations.filter((l) => l.is_active);
      setUnits(master.units);
      setLocations(activeLocs);
      setBalances(inv.balances);
      setRecentOrders(ord.items);

      if (activeLocs.length > 0) {
        setLocationId((prev) => (prev && activeLocs.some((l) => l.id === prev) ? prev : activeLocs[0].id));
      }

      const activeBals = inv.balances.filter((b) => b.is_active !== false);
      const preferredInv = activeBals.find((b) => b.is_default) || activeBals[0];
      if (preferredInv) {
        setInvLocationId((prev) =>
          prev && activeBals.some((b) => b.location_id === prev) ? prev : preferredInv.location_id
        );
      }
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = requesterName.trim();
    if (!locationId) {
      setFormError('Silakan pilih lokasi tujuan/pengambilan terlebih dahulu.');
      return;
    }
    if (!cleanName) {
      setFormError('Silakan ketik nama pemesan / pengambil galon.');
      return;
    }
    if (!Number.isInteger(takenQty) || takenQty <= 0) {
      setFormError('Jumlah galon yang diambil minimal 1.');
      return;
    }
    if (!Number.isInteger(emptyReturnedQty) || emptyReturnedQty < 0) {
      setFormError('Jumlah galon kosong yang disetorkan tidak boleh negatif.');
      return;
    }
    if (completeImmediately && !invLocationId) {
      setFormError('Lokasi gudang penyimpanan stok galon tidak ditemukan.');
      return;
    }
    if (completeImmediately && selectedBalance && selectedBalance.qty_filled < takenQty) {
      setFormError(
        `Stok galon isi di ${selectedBalance.location_name} tidak mencukupi (tersedia ${selectedBalance.qty_filled}, akan diambil ${takenQty}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: OrderRecord; completed: boolean }>(
        '/orders/admin-gallon-quick',
        {
          method: 'POST',
          body: {
            location_id: locationId,
            requester_name: cleanName,
            taken_qty: takenQty,
            empty_returned_qty: emptyReturnedQty,
            inventory_location_id: completeImmediately ? invLocationId : undefined,
            complete_immediately: completeImmediately,
            notes: notes.trim() || undefined,
          },
        }
      );

      setLastCreated(res.order);
      showToast(
        res.completed ? 'Order Galon Tercatat & Stok Diperbarui' : 'Order Galon Masuk Antrean',
        `${res.order.order_number} atas nama ${res.order.requester_name} (${takenQty} isi diambil, ${emptyReturnedQty} kosong disetor).`
      );

      setRequesterName('');
      setTakenQty(1);
      setEmptyReturnedQty(1);
      setNotes('');
      await loadData();
    } catch (err) {
      const msg = (err as Error).message;
      setFormError(msg);
      showToast('Gagal Menyimpan Order Galon', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Input Order Galon Cepat (Bantuan Admin)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Menu khusus Admin untuk membantu pencatatan pengambilan air galon bagi user yang mengalami kendala pengisian mandiri.
          </p>
        </div>
        {onOpenInventory && (
          <button
            type="button"
            onClick={onOpenInventory}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 w-fit"
          >
            <Package className="w-3.5 h-3.5 text-[#1755CE]" />
            <span>Buka Inventory Galon</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Input Cepat */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
            <div className="w-8 h-8 rounded-lg bg-[#1755CE]/10 flex items-center justify-center shrink-0">
              <Droplets className="w-4 h-4 text-[#1755CE]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Form Pengisian Ringkas</h3>
              <p className="text-[11px] text-slate-500">
                Cukup pilih lokasi, ketik nama, dan isi jumlah galon diambil serta kosong disetor.
              </p>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {lastCreated && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Tersimpan: <span className="font-mono">{lastCreated.order_number}</span>
                  </div>
                  <div className="text-[11px] text-emerald-800 mt-0.5">
                    {lastCreated.requester_name} · {lastCreated.location_label}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectOrder(lastCreated.id)}
                className="text-[11px] font-semibold text-emerald-700 hover:underline shrink-0"
              >
                Detail
              </button>
            </div>
          )}

          {/* 1. Pilih Lokasi */}
          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1">
              1. Pilih Lokasi *
            </label>
            <div className="relative">
              <select
                required
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1755CE]/20 focus:border-[#1755CE]"
              >
                {locations.length === 0 ? (
                  <option value="">-- Belum ada lokasi aktif --</option>
                ) : (
                  locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.building} · {l.floor} · {l.room}
                      {l.unit_name && l.unit_name !== '-' ? ` (${l.unit_name})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
            {selectedLocation && (
              <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                <MapPin className="w-3 h-3 text-slate-400" />
                <span>
                  Unit tercatat otomatis:{' '}
                  <strong className="text-slate-700">
                    {selectedLocation.unit_name && selectedLocation.unit_name !== '-'
                      ? selectedLocation.unit_name
                      : units.find((u) => u.is_active)?.name || 'Operasional Umum'}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* 2. Ketik Nama Manual */}
          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1">
              2. Nama Pemesan / Pengambil (Ketik Manual) *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={requesterName}
              onChange={(e) => setRequesterName(e.target.value)}
              placeholder="Contoh: Pak Ahmad / Ibu Rina (Ruang Guru SD)"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1755CE]/20 focus:border-[#1755CE]"
            />
          </div>

          {/* 3 & 4. Jumlah Galon Diambil & Kosong Disetorkan */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                3. Galon Diambil (Isi) *
              </label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={takenQty}
                onChange={(e) => setTakenQty(Math.max(1, parseInt(e.target.value || '1', 10)))}
                className="w-full px-3 py-2.5 font-mono tabular-nums font-bold text-[#1755CE] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1755CE]/20 focus:border-[#1755CE]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                4. Galon Kosong Disetor *
              </label>
              <input
                type="number"
                min={0}
                max={500}
                required
                value={emptyReturnedQty}
                onChange={(e) => setEmptyReturnedQty(Math.max(0, parseInt(e.target.value || '0', 10)))}
                className="w-full px-3 py-2.5 font-mono tabular-nums font-bold text-slate-800 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1755CE]/20 focus:border-[#1755CE]"
              />
            </div>
          </div>

          {/* Opsi Gudang & Pemotongan Stok Langsung */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={completeImmediately}
                onChange={(e) => setCompleteImmediately(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <span className="font-semibold text-slate-800">
                  Langsung selesaikan &amp; potong stok gudang otomatis
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Jika dicentang, stok galon isi berkurang dan galon kosong bertambah langsung. Nonaktifkan jika hanya ingin membuat antrean order.
                </p>
              </div>
            </label>

            {completeImmediately && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Diambil dari Lokasi Penyimpanan Stok
                </label>
                <select
                  value={invLocationId}
                  onChange={(e) => setInvLocationId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                >
                  {activeBalances.map((b) => (
                    <option key={b.location_id} value={b.location_id}>
                      {b.location_code} · {b.location_name} (Isi: {b.qty_filled} | Kosong: {b.qty_empty})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Catatan Opsional */}
          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1">Catatan (Opsional)</label>
            <input
              type="text"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Misal: Diambil langsung di pantry / kendala akses user"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || locations.length === 0}
            className="w-full py-2.5 px-4 rounded-lg bg-[#1755CE] hover:bg-[#1244a8] text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
          >
            <UserCheck className="w-4 h-4" />
            <span>
              {submitting
                ? 'Menyimpan...'
                : completeImmediately
                ? 'Simpan Pengambilan & Update Stok Galon'
                : 'Simpan sebagai Antrean Order Galon'}
            </span>
          </button>
        </form>

        {/* Tabel Ringkas Order Galon Terbaru */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden h-fit">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Riwayat Order Air Galon Terbaru</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Termasuk order yang diinput cepat oleh Admin serta pesanan reguler dari unit.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50"
              title="Segarkan daftar"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="py-2.5 px-4">Order &amp; Waktu</th>
                  <th className="py-2.5 px-3">Nama &amp; Lokasi</th>
                  <th className="py-2.5 px-3 text-right">Diambil / Kosong</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-slate-500">
                      Belum ada transaksi order galon tercatat.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => {
                    const taken = o.item.gallon_delivered_qty ?? o.item.gallon_requested_qty ?? 0;
                    const empty =
                      o.item.gallon_empty_received_qty ?? o.item.gallon_empty_return_planned ?? 0;
                    return (
                      <tr
                        key={o.id}
                        onClick={() => onSelectOrder(o.id)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="font-mono tabular-nums font-semibold text-[#1755CE]">
                            {o.order_number}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {formatDateTimeID(o.created_at)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{o.requester_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {o.location_label || o.unit_name}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-bold text-[#1755CE]">{taken}</span> isi ·{' '}
                          <span className="font-semibold text-slate-700">{empty}</span> ksg
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <OrderStatusText status={o.status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
