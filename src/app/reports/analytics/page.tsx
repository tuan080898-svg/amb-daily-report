'use client';

import { useState, useMemo, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import ProductTrendView from '@/components/ProductTrendView';
import { useAppState } from '@/lib/store';
import { isManagerRole } from '@/lib/roles';
import { toDateString, formatCurrency } from '@/lib/utils';
import { Channel } from '@/lib/types';
import { getSkuProducts } from '@/lib/sku';

function getMonthStart(d: Date): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
}

function getMonthEnd(d: Date): string {
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const y = last.getFullYear();
  const m = String(last.getMonth() + 1).padStart(2, '0');
  const day = String(last.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={null}>
      <AnalyticsTabs />
    </Suspense>
  );
}

// Trang Phân tích gồm 2 thẻ; thẻ đang mở ghi trên địa chỉ (?tab=bien-dong) để mở thẳng từ Tổng quan
function AnalyticsTabs() {
  const router = useRouter();
  const tab = useSearchParams().get('tab') === 'bien-dong' ? 'bien-dong' : 'chi-tiet';
  return (
    <>
      <div className="max-w-5xl mx-auto px-6 pt-4">
        <div role="tablist" className="flex gap-1 border-b border-slate-700/50">
          {([['chi-tiet', 'Phân tích chi tiết'], ['bien-dong', 'Biến động sản phẩm']] as const).map(function(item) {
            const active = tab === item[0];
            return (
              <button key={item[0]} type="button" role="tab" aria-selected={active}
                onClick={function() { router.replace(item[0] === 'bien-dong' ? '/reports/analytics?tab=bien-dong' : '/reports/analytics', { scroll: false }); }}
                className={'px-4 py-2 text-sm border-b-2 -mb-px transition-colors ' + (active ? 'border-blue-500 text-blue-400 font-medium' : 'border-transparent text-gray-400 hover:text-gray-200')}>
                {item[1]}
              </button>
            );
          })}
        </div>
      </div>
      {tab === 'bien-dong' ? <ProductTrendView /> : <DetailView />}
    </>
  );
}

function DetailView() {
  const { currentUser, shops, analyticsImports, deleteAnalytics, getUserShops } = useAppState();
  const userShops = useMemo(function() {
    if (!currentUser) return [];
    return getUserShops(currentUser.id);
  }, [currentUser, getUserShops]);
  const userShopIds = useMemo(function() { return new Set(userShops.map(function(s) { return s.id; })); }, [userShops]);
  const imports = useMemo(function() { return analyticsImports.filter(function(imp) { return userShopIds.has(imp.shopId); }); }, [analyticsImports, userShopIds]);
  const [filterShop, setFilterShop] = useState('all');
  const [filterChannel, setFilterChannel] = useState<Channel | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activeRange, setActiveRange] = useState<string>('all');
  const [initialized, setInitialized] = useState(false);
  const [showAllImports, setShowAllImports] = useState(false);
  const [showAllProvinces, setShowAllProvinces] = useState(false);
  const [showAllProducts, setShowAllProducts] = useState(false);
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null);

  useEffect(function() {
    if (initialized || imports.length === 0) return;
    const allFrom = imports.map(function(i) { return i.dateFrom; }).sort();
    const allTo = imports.map(function(i) { return i.dateTo; }).sort();
    setDateFrom(allFrom[0]);
    setDateTo(allTo[allTo.length - 1]);
    setInitialized(true);
  }, [imports, initialized]);

  const shopOptions = useMemo(function() {
    const seen = new Set<string>();
    return imports
      .filter(function(imp) {
        if (seen.has(imp.shopId)) return false;
        seen.add(imp.shopId);
        return true;
      })
      .map(function(imp) {
        const shop = shops.find(function(s) { return s.id === imp.shopId; });
        return { id: imp.shopId, name: shop?.name || imp.shopName, channel: shop?.channel || '' };
      });
  }, [imports, shops]);

  const filteredImports = useMemo(function() {
    return imports.filter(function(imp) {
      if (filterShop !== 'all' && imp.shopId !== filterShop) return false;
      if (filterChannel !== 'all') {
        const shop = shops.find(function(s) { return s.id === imp.shopId; });
        if (shop && shop.channel !== filterChannel) return false;
      }
      if (dateFrom && imp.dateTo < dateFrom) return false;
      if (dateTo && imp.dateFrom > dateTo) return false;
      return true;
    });
  }, [imports, filterShop, filterChannel, dateFrom, dateTo, shops]);

  // Merge hourly data across filtered imports (per-day when available)
  const mergedHourly = useMemo(function() {
    const hourly: { hour: number; revenue: number; orders: number }[] = [];
    for (var h = 0; h < 24; h++) {
      hourly.push({ hour: h, revenue: 0, orders: 0 });
    }
    filteredImports.forEach(function(imp) {
      if (imp.dailyHourly && dateFrom && dateTo) {
        Object.keys(imp.dailyHourly).forEach(function(day) {
          if (day >= dateFrom && day <= dateTo) {
            imp.dailyHourly![day].forEach(function(hd) {
              if (hd.hour >= 0 && hd.hour < 24) {
                hourly[hd.hour].revenue += hd.revenue;
                hourly[hd.hour].orders += hd.orders;
              }
            });
          }
        });
      } else {
        imp.hourlyData.forEach(function(hd) {
          if (hd.hour >= 0 && hd.hour < 24) {
            hourly[hd.hour].revenue += hd.revenue;
            hourly[hd.hour].orders += hd.orders;
          }
        });
      }
    });
    return hourly;
  }, [filteredImports, dateFrom, dateTo]);

  // Merge province data across filtered imports (per-day when available)
  const mergedProvince = useMemo(function() {
    const provMap: Record<string, { revenue: number; orders: number }> = {};
    filteredImports.forEach(function(imp) {
      if (imp.dailyProvince && dateFrom && dateTo) {
        Object.keys(imp.dailyProvince).forEach(function(day) {
          if (day >= dateFrom && day <= dateTo) {
            imp.dailyProvince![day].forEach(function(pd) {
              if (!provMap[pd.province]) provMap[pd.province] = { revenue: 0, orders: 0 };
              provMap[pd.province].revenue += pd.revenue;
              provMap[pd.province].orders += pd.orders;
            });
          }
        });
      } else {
        imp.provinceData.forEach(function(pd) {
          if (!provMap[pd.province]) provMap[pd.province] = { revenue: 0, orders: 0 };
          provMap[pd.province].revenue += pd.revenue;
          provMap[pd.province].orders += pd.orders;
        });
      }
    });
    return Object.entries(provMap)
      .map(function(entry) {
        return { province: entry[0], revenue: entry[1].revenue, orders: entry[1].orders };
      })
      .sort(function(a, b) { return b.revenue - a.revenue; });
  }, [filteredImports, dateFrom, dateTo]);

  const totalRevenue = useMemo(function() {
    return mergedHourly.reduce(function(sum, h) { return sum + h.revenue; }, 0);
  }, [mergedHourly]);

  const totalOrders = useMemo(function() {
    return mergedHourly.reduce(function(sum, h) { return sum + h.orders; }, 0);
  }, [mergedHourly]);

  const maxHourlyRevenue = useMemo(function() {
    return Math.max.apply(null, mergedHourly.map(function(h) { return h.revenue; }));
  }, [mergedHourly]);

  // Find peak hours (top 3)
  const peakHours = useMemo(function() {
    return mergedHourly
      .filter(function(h) { return h.revenue > 0; })
      .sort(function(a, b) { return b.revenue - a.revenue; })
      .slice(0, 3)
      .map(function(h) { return h.hour; })
      .sort(function(a, b) { return a - b; });
  }, [mergedHourly]);

  const totalProvinceRevenue = useMemo(function() {
    return mergedProvince.reduce(function(sum, p) { return sum + p.revenue; }, 0);
  }, [mergedProvince]);

  const mergedProductProvince = useMemo(function() {
    const ppMap: Record<string, { revenue: number; orders: number }> = {};
    filteredImports.forEach(function(imp) {
      if (imp.dailyProductProvince && dateFrom && dateTo) {
        Object.keys(imp.dailyProductProvince).forEach(function(day) {
          if (day >= dateFrom && day <= dateTo) {
            imp.dailyProductProvince![day].forEach(function(pp) {
              var key = pp.sku + '||' + pp.province;
              if (!ppMap[key]) ppMap[key] = { revenue: 0, orders: 0 };
              ppMap[key].revenue += pp.revenue;
              ppMap[key].orders += pp.orders;
            });
          }
        });
      } else if (imp.productProvinceData) {
        imp.productProvinceData.forEach(function(pp) {
          var key = pp.sku + '||' + pp.province;
          if (!ppMap[key]) ppMap[key] = { revenue: 0, orders: 0 };
          ppMap[key].revenue += pp.revenue;
          ppMap[key].orders += pp.orders;
        });
      }
    });
    const productMap: Record<string, { totalRevenue: number; totalOrders: number; provinces: { province: string; revenue: number; orders: number }[] }> = {};
    Object.entries(ppMap).forEach(function(entry) {
      var parts = entry[0].split('||');
      var sku = parts[0]; var province = parts[1];
      var items = getSkuProducts(sku);
      var productName = items.length > 0 ? items.map(function(it) { return it.product; }).join(' + ') : sku;
      if (!productMap[productName]) productMap[productName] = { totalRevenue: 0, totalOrders: 0, provinces: [] };
      productMap[productName].totalRevenue += entry[1].revenue;
      productMap[productName].totalOrders += entry[1].orders;
      var existing = productMap[productName].provinces.find(function(p) { return p.province === province; });
      if (existing) {
        existing.revenue += entry[1].revenue;
        existing.orders += entry[1].orders;
      } else {
        productMap[productName].provinces.push({ province: province, revenue: entry[1].revenue, orders: entry[1].orders });
      }
    });
    return Object.entries(productMap)
      .map(function(entry) {
        entry[1].provinces.sort(function(a, b) { return b.revenue - a.revenue; });
        return { product: entry[0], totalRevenue: entry[1].totalRevenue, totalOrders: entry[1].totalOrders, provinces: entry[1].provinces };
      })
      .sort(function(a, b) { return b.totalRevenue - a.totalRevenue; });
  }, [filteredImports, dateFrom, dateTo]);

  const shopFilteredImports = useMemo(function() {
    return imports.filter(function(imp) {
      if (filterShop !== 'all' && imp.shopId !== filterShop) return false;
      if (filterChannel !== 'all') {
        var shop = shops.find(function(s) { return s.id === imp.shopId; });
        if (shop && shop.channel !== filterChannel) return false;
      }
      return true;
    });
  }, [imports, filterShop, filterChannel, shops]);

  const availableDates = useMemo(function() {
    var dateSet = new Set<string>();
    shopFilteredImports.forEach(function(imp) {
      if (imp.dailyProvince) {
        Object.keys(imp.dailyProvince).forEach(function(d) { dateSet.add(d); });
      } else if (imp.dailyHourly) {
        Object.keys(imp.dailyHourly).forEach(function(d) { dateSet.add(d); });
      }
    });
    return Array.from(dateSet).sort().reverse();
  }, [shopFilteredImports]);

  function setQuickRange(type: 'all' | 'today' | 'yesterday' | 'last7days' | 'thisMonth' | 'lastMonth' | 'last3Months') {
    setActiveRange(type);
    setShowAllProvinces(false);
    const now = new Date();
    if (type === 'all') {
      if (imports.length > 0) {
        const allFrom = imports.map(function(i) { return i.dateFrom; }).sort();
        const allTo = imports.map(function(i) { return i.dateTo; }).sort();
        setDateFrom(allFrom[0]);
        setDateTo(allTo[allTo.length - 1]);
      }
    } else if (type === 'today') {
      const d = toDateString(now);
      setDateFrom(d);
      setDateTo(d);
    } else if (type === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const d = toDateString(y);
      setDateFrom(d);
      setDateTo(d);
    } else if (type === 'last7days') {
      const from = new Date(now);
      from.setDate(from.getDate() - 6);
      setDateFrom(toDateString(from));
      setDateTo(toDateString(now));
    } else if (type === 'thisMonth') {
      setDateFrom(getMonthStart(now));
      setDateTo(getMonthEnd(now));
    } else if (type === 'lastMonth') {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      setDateFrom(getMonthStart(prev));
      setDateTo(getMonthEnd(prev));
    } else if (type === 'last3Months') {
      const prev3 = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      setDateFrom(getMonthStart(prev3));
      setDateTo(getMonthEnd(now));
    }
  }

  function selectSingleDate(d: string) {
    setDateFrom(d);
    setDateTo(d);
    setActiveRange('day:' + d);
    setShowAllProvinces(false);
  }

  function handleDeleteImport(idx: number) {
    if (currentUser && isManagerRole(currentUser.role)) return; // quản lý chi nhánh chỉ xem
    const imp = imports[idx];
    if (imp?.id) deleteAnalytics(imp.id);
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-100">Phân tích chi tiết</h1>
          <p className="text-sm text-gray-500 mt-1">
            {filteredImports.length > 0
              ? formatCurrency(totalRevenue) + ' doanh thu | ' + totalOrders.toLocaleString() + ' đơn hàng'
              : 'Dữ liệu phân tích từ các lần import đơn hàng'}
          </p>
        </div>
        {imports.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={filterShop}
              onChange={function(e) { setFilterShop(e.target.value); }}
              className="px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-200"
            >
              <option value="all">Tất cả shop</option>
              {shopOptions.map(function(s) {
                return <option key={s.id} value={s.id}>{s.name}</option>;
              })}
            </select>
            <select
              value={filterChannel}
              onChange={function(e) { setFilterChannel(e.target.value as Channel | 'all'); }}
              className="px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-200"
            >
              <option value="all">Tất cả kênh</option>
              <option value="Shopee">Shopee</option>
              <option value="TikTok">TikTok</option>
            </select>
            <div className="flex items-center gap-1.5 border border-slate-600 rounded-lg px-3 py-2 bg-slate-800">
              <input
                type="date"
                value={dateFrom}
                onChange={function(e) { setDateFrom(e.target.value); if (e.target.value > dateTo) setDateTo(e.target.value); }}
                className="text-sm outline-none bg-transparent text-gray-200"
              />
              <span className="text-gray-500 text-xs">&rarr;</span>
              <input
                type="date"
                value={dateTo}
                onChange={function(e) { setDateTo(e.target.value); if (e.target.value < dateFrom) setDateFrom(e.target.value); }}
                className="text-sm outline-none bg-transparent text-gray-200"
              />
            </div>
          </div>
        )}
      </div>

      {/* Quick date buttons */}
      {imports.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="text-xs text-gray-500">Nhanh:</span>
          {([['all', 'Tất cả'], ['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['last7days', '7 ngày'], ['thisMonth', 'Tháng này'], ['lastMonth', 'Tháng trước'], ['last3Months', '3 tháng']] as [string, string][]).map(function(item) {
            return <button key={item[0]} onClick={function() { setQuickRange(item[0] as 'all' | 'today' | 'yesterday' | 'last7days' | 'thisMonth' | 'lastMonth' | 'last3Months'); }} className={'px-3 py-1 text-xs rounded-lg border transition-colors ' + (activeRange === item[0] ? 'bg-blue-600 text-white border-blue-500 font-medium' : 'bg-slate-800 text-gray-300 hover:bg-slate-700 border-slate-700')}>{item[1]}</button>;
          })}
        </div>
      )}

      {/* Individual date chips */}
      {imports.length > 0 && availableDates.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs text-gray-500">Chọn ngày:</span>
            <span className="text-xs text-gray-600">({availableDates.length} ngày có dữ liệu)</span>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {availableDates.map(function(d) {
              var parts = d.split('-');
              var label = parseInt(parts[2]) + '/' + parseInt(parts[1]);
              var isSelected = activeRange === 'day:' + d;
              var isInRange = d >= dateFrom && d <= dateTo && activeRange !== 'day:' + d;
              return (
                <button
                  key={d}
                  onClick={function() { selectSingleDate(d); }}
                  className={'px-2.5 py-1 text-xs rounded-lg border transition-colors ' + (
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                      : isInRange
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                        : 'bg-slate-800 text-gray-400 hover:bg-slate-700 border-slate-700 hover:text-gray-200'
                  )}
                  title={d}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-6">
        {/* Summary stats */}
        {filteredImports.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-700/50 rounded-xl p-4">
              <p className="text-xs text-gray-500 mb-1">Lần import</p>
              <p className="text-2xl font-bold text-gray-100">{filteredImports.length}</p>
            </div>
            <div className="bg-slate-900 border border-slate-700/50 rounded-xl p-4">
              <p className="text-xs text-gray-500 mb-1">Tổng doanh thu</p>
              <p className="text-2xl font-bold text-emerald-400">{formatCurrency(totalRevenue)}</p>
            </div>
            <div className="bg-slate-900 border border-slate-700/50 rounded-xl p-4">
              <p className="text-xs text-gray-500 mb-1">Tổng đơn hàng</p>
              <p className="text-2xl font-bold text-blue-400">{totalOrders.toLocaleString()}</p>
            </div>
            <div className="bg-slate-900 border border-slate-700/50 rounded-xl p-4">
              <p className="text-xs text-gray-500 mb-1">Số tỉnh/thành</p>
              <p className="text-2xl font-bold text-violet-400">{mergedProvince.length}</p>
            </div>
          </div>
        )}

        {/* Section 1: Hourly chart */}
        {filteredImports.length > 0 && maxHourlyRevenue > 0 && (
          <div className="bg-slate-900 border border-slate-700/50 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-700/50">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-gray-100">Doanh thu theo giờ</h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {dateFrom === dateTo
                      ? 'Ngày ' + parseInt(dateFrom.split('-')[2]) + '/' + parseInt(dateFrom.split('-')[1])
                      : 'Phân bổ doanh thu 24 giờ trong ngày'}
                  </p>
                </div>
                {peakHours.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">Khung giờ cao điểm:</span>
                    <span className="inline-flex px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-400">
                      {peakHours.map(function(h) { return h + 'h'; }).join(', ')}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <div className="p-5">
              {/* Bar chart */}
              <div className="flex items-end gap-1 h-48 mb-2">
                {mergedHourly.map(function(h) {
                  const heightPct = maxHourlyRevenue > 0 ? (h.revenue / maxHourlyRevenue) * 100 : 0;
                  const isPeak = peakHours.indexOf(h.hour) >= 0;
                  return (
                    <div key={h.hour} className="flex-1 flex flex-col items-center justify-end h-full group relative">
                      {/* Tooltip */}
                      <div className="absolute bottom-full mb-2 hidden group-hover:block z-10">
                        <div className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-xs whitespace-nowrap shadow-xl">
                          <p className="font-semibold text-gray-200">{h.hour}h00</p>
                          <p className="text-emerald-400">{formatCurrency(h.revenue)} VND</p>
                          <p className="text-blue-400">{h.orders} đơn</p>
                        </div>
                      </div>
                      {/* Bar */}
                      <div
                        className={'w-full rounded-t transition-all ' + (isPeak ? 'bg-emerald-500' : h.revenue > 0 ? 'bg-blue-500/70' : 'bg-slate-700/30')}
                        style={{ height: Math.max(heightPct, h.revenue > 0 ? 2 : 0) + '%' }}
                      />
                    </div>
                  );
                })}
              </div>
              {/* Hour labels */}
              <div className="flex gap-1">
                {mergedHourly.map(function(h) {
                  return (
                    <div key={h.hour} className="flex-1 text-center">
                      <p className="text-[10px] text-gray-500">{h.hour}</p>
                    </div>
                  );
                })}
              </div>
              {/* Order count row */}
              <div className="flex gap-1 mt-1">
                {mergedHourly.map(function(h) {
                  return (
                    <div key={h.hour} className="flex-1 text-center">
                      <p className={'text-[9px] ' + (h.orders > 0 ? 'text-blue-400' : 'text-transparent')}>{h.orders}</p>
                    </div>
                  );
                })}
              </div>
              {/* Legend */}
              <div className="flex items-center justify-center gap-6 mt-4 pt-3 border-t border-slate-800">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded bg-emerald-500" />
                  <span className="text-xs text-gray-400">Giờ cao điểm</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded bg-blue-500/70" />
                  <span className="text-xs text-gray-400">Doanh thu</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[9px] text-blue-400">N</span>
                  <span className="text-xs text-gray-400">Số đơn</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section 2: Province table */}
        {mergedProvince.length > 0 && (
          <div className="bg-slate-900 border border-slate-700/50 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-700/50">
              <h2 className="font-semibold text-gray-100">Doanh thu theo tỉnh/thành</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {dateFrom === dateTo
                  ? 'Ngày ' + parseInt(dateFrom.split('-')[2]) + '/' + parseInt(dateFrom.split('-')[1]) + ' — '
                  : dateFrom && dateTo
                    ? parseInt(dateFrom.split('-')[2]) + '/' + parseInt(dateFrom.split('-')[1]) + ' → ' + parseInt(dateTo.split('-')[2]) + '/' + parseInt(dateTo.split('-')[1]) + ' — '
                    : ''}
                Top {mergedProvince.length} tỉnh/thành phố — tổng {formatCurrency(totalProvinceRevenue)} VND
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-800/80 border-b border-slate-700/50">
                    <th className="text-center px-4 py-2.5 font-medium text-gray-400 w-14">#</th>
                    <th className="text-left px-4 py-2.5 font-medium text-gray-400">Tỉnh/Thành</th>
                    <th className="text-right px-4 py-2.5 font-medium text-gray-400">Doanh thu</th>
                    <th className="text-right px-4 py-2.5 font-medium text-gray-400">Số đơn</th>
                    <th className="text-center px-4 py-2.5 font-medium text-gray-400 w-40">Tỷ trọng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {(showAllProvinces ? mergedProvince : mergedProvince.slice(0, 20)).map(function(item, i) {
                    var pct = totalProvinceRevenue > 0 ? item.revenue / totalProvinceRevenue : 0;
                    return (
                      <tr key={i} className="hover:bg-slate-800/50">
                        <td className="px-4 py-3 text-center">
                          {i < 3 ? (
                            <span className={'inline-flex w-7 h-7 rounded-full items-center justify-center text-xs font-bold ' + (
                              i === 0 ? 'bg-yellow-500/15 text-yellow-400' :
                              i === 1 ? 'bg-gray-400/15 text-gray-300' :
                              'bg-amber-700/15 text-amber-600'
                            )}>{i + 1}</span>
                          ) : (
                            <span className="text-gray-500">{i + 1}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={'font-medium ' + (i < 3 ? 'text-gray-100' : 'text-gray-300')}>{item.province}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className={'font-semibold ' + (i < 3 ? 'text-emerald-400 text-base' : 'text-gray-200')}>{formatCurrency(item.revenue)}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-gray-400">{item.orders.toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className={'h-full rounded-full ' + (i === 0 ? 'bg-yellow-500' : i < 3 ? 'bg-emerald-500' : 'bg-blue-500')}
                                style={{ width: Math.max(pct * 100, 1) + '%' }}
                              />
                            </div>
                            <span className="text-xs text-gray-400 w-12 text-right">{(pct * 100).toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {mergedProvince.length > 20 && (
                <div className="px-5 py-3 border-t border-slate-700/50 text-center">
                  <button
                    onClick={function() { setShowAllProvinces(!showAllProvinces); }}
                    className="text-sm text-blue-400 hover:text-blue-300"
                  >{showAllProvinces ? 'Thu gọn' : 'Xem tất cả ' + mergedProvince.length + ' tỉnh/thành'}</button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Section 3: Product × Province */}
        {mergedProductProvince.length > 0 && (
          <div className="bg-slate-900 border border-slate-700/50 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-700/50">
              <h2 className="font-semibold text-gray-100">Sản phẩm bán chạy theo tỉnh/thành</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {mergedProductProvince.length} sản phẩm — Bấm vào sản phẩm để xem chi tiết tỉnh/thành
              </p>
            </div>
            <div className="divide-y divide-slate-800">
              {(showAllProducts ? mergedProductProvince : mergedProductProvince.slice(0, 10)).map(function(item, i) {
                var isExpanded = expandedProduct === item.product;
                var topProvince = item.provinces[0];
                return (
                  <div key={i}>
                    <button
                      onClick={function() { setExpandedProduct(isExpanded ? null : item.product); }}
                      className="w-full flex items-center gap-4 px-5 py-3 hover:bg-slate-800/50 transition-colors text-left"
                    >
                      <span className="w-8 text-center shrink-0">
                        {i < 3 ? (
                          <span className={'inline-flex w-7 h-7 rounded-full items-center justify-center text-xs font-bold ' + (
                            i === 0 ? 'bg-yellow-500/15 text-yellow-400' :
                            i === 1 ? 'bg-gray-400/15 text-gray-300' :
                            'bg-amber-700/15 text-amber-600'
                          )}>{i + 1}</span>
                        ) : (
                          <span className="text-gray-500 text-sm">{i + 1}</span>
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className={'font-medium truncate ' + (i < 3 ? 'text-gray-100' : 'text-gray-300')}>{item.product}</p>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {item.provinces.length} tỉnh/thành — Top: <span className="text-emerald-400">{topProvince?.province}</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={'font-semibold ' + (i < 3 ? 'text-emerald-400' : 'text-gray-200')}>{formatCurrency(item.totalRevenue)}</p>
                        <p className="text-xs text-gray-500">{item.totalOrders.toLocaleString()} đơn</p>
                      </div>
                      <svg className={'w-4 h-4 text-gray-500 transition-transform shrink-0 ' + (isExpanded ? 'rotate-180' : '')} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
                    </button>
                    {isExpanded && (
                      <div className="bg-slate-800/30 px-5 pb-3">
                        <div className="ml-8">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-xs text-gray-500">
                                <th className="text-left py-1.5 font-medium">#</th>
                                <th className="text-left py-1.5 font-medium">Tỉnh/Thành</th>
                                <th className="text-right py-1.5 font-medium">Doanh thu</th>
                                <th className="text-right py-1.5 font-medium">Đơn</th>
                                <th className="text-center py-1.5 font-medium w-28">Tỷ trọng</th>
                              </tr>
                            </thead>
                            <tbody>
                              {item.provinces.slice(0, 10).map(function(pv, j) {
                                var pvPct = item.totalRevenue > 0 ? pv.revenue / item.totalRevenue : 0;
                                return (
                                  <tr key={j} className="border-t border-slate-700/30">
                                    <td className="py-1.5 text-gray-500 text-xs">{j + 1}</td>
                                    <td className="py-1.5 text-gray-300">{pv.province}</td>
                                    <td className="py-1.5 text-right text-gray-200">{formatCurrency(pv.revenue)}</td>
                                    <td className="py-1.5 text-right text-gray-400">{pv.orders.toLocaleString()}</td>
                                    <td className="py-1.5">
                                      <div className="flex items-center gap-1.5">
                                        <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                                          <div className="h-full rounded-full bg-violet-500" style={{ width: Math.max(pvPct * 100, 1) + '%' }} />
                                        </div>
                                        <span className="text-xs text-gray-500 w-10 text-right">{(pvPct * 100).toFixed(1)}%</span>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                              {item.provinces.length > 10 && (
                                <tr className="border-t border-slate-700/30">
                                  <td colSpan={5} className="py-1.5 text-center text-xs text-gray-500">
                                    +{item.provinces.length - 10} tỉnh/thành khác
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {mergedProductProvince.length > 10 && (
              <div className="px-5 py-3 border-t border-slate-700/50 text-center">
                <button
                  onClick={function() { setShowAllProducts(!showAllProducts); }}
                  className="text-sm text-blue-400 hover:text-blue-300"
                >{showAllProducts ? 'Thu gọn' : 'Xem tất cả ' + mergedProductProvince.length + ' sản phẩm'}</button>
              </div>
            )}
          </div>
        )}

        {/* Section 4: Import history */}
        {imports.length > 0 && (
          <div className="bg-slate-900 border border-slate-700/50 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-700/50 flex items-center justify-between">
              <h2 className="font-semibold text-gray-100 text-sm">Lịch sử import phân tích ({imports.length})</h2>
              {imports.length > 10 && (
                <button
                  onClick={function() { setShowAllImports(!showAllImports); }}
                  className="text-xs text-blue-400 hover:text-blue-300"
                >{showAllImports ? 'Thu gọn' : 'Xem tất cả'}</button>
              )}
            </div>
            <div className="divide-y divide-slate-800">
              {(showAllImports ? imports : imports.slice(0, 10)).map(function(imp, i) {
                var shop = shops.find(function(s) { return s.id === imp.shopId; });
                return (
                  <div key={imp.id || i} className="flex items-center justify-between px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className={'inline-flex px-2 py-0.5 rounded text-xs font-medium ' + (
                        shop?.channel === 'TikTok' ? 'bg-pink-500/15 text-pink-400' : 'bg-orange-500/15 text-orange-400'
                      )}>{shop?.channel || 'Shop'}</span>
                      <div>
                        <p className="text-sm text-gray-200">{shop?.name || imp.shopName}</p>
                        <p className="text-xs text-gray-500">
                          {imp.dateFrom} &rarr; {imp.dateTo} | {imp.provinceData.length} tỉnh
                        </p>
                      </div>
                    </div>
                    {!(currentUser && isManagerRole(currentUser.role)) && (
                    <button
                      onClick={function() { handleDeleteImport(i); }}
                      className="p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                      title="Xoá"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Empty state */}
        {imports.length === 0 && (
          <div className="text-center py-12">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-slate-800 flex items-center justify-center">
              <span className="text-3xl">📈</span>
            </div>
            <p className="text-gray-400 font-medium">Chưa có dữ liệu phân tích</p>
            <p className="text-sm text-gray-500 mt-1">Dữ liệu sẽ tự động xuất hiện khi import đơn hàng ở trang Nhập báo cáo</p>
          </div>
        )}

        {/* No results for filter */}
        {imports.length > 0 && filteredImports.length === 0 && (
          <div className="text-center py-8">
            <p className="text-gray-400">Không có dữ liệu phân tích trong khoảng thời gian này</p>
            {availableDates.length > 0 ? (
              <div className="mt-3">
                <p className="text-sm text-gray-500 mb-2">
                  {filterShop !== 'all'
                    ? 'Shop này có dữ liệu các ngày:'
                    : 'Dữ liệu có sẵn các ngày:'}
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {availableDates.slice(0, 14).map(function(d) {
                    var parts = d.split('-');
                    var label = parseInt(parts[2]) + '/' + parseInt(parts[1]);
                    return (
                      <button
                        key={d}
                        onClick={function() { selectSingleDate(d); }}
                        className="px-2.5 py-1 text-xs rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors"
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mt-3">
                <p className="text-sm text-gray-500">
                  {filterShop !== 'all'
                    ? 'Shop này chưa có dữ liệu phân tích. Hãy import đơn hàng cho shop này.'
                    : 'Dữ liệu có sẵn: ' + imports.map(function(i) { return i.dateFrom; }).sort()[0] + ' → ' + imports.map(function(i) { return i.dateTo; }).sort().reverse()[0]}
                </p>
                <button
                  onClick={function() { setFilterShop('all'); setQuickRange('all'); }}
                  className="mt-3 px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition-colors"
                >Xem tất cả</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
