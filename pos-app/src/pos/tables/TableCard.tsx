import React from 'react';
import { type PosTable, formatElapsedDuration } from './types';
import { Users, Clock } from 'lucide-react';
import { useRestaurantTheme } from '../theme/useRestaurantTheme';

interface TableCardProps {
  table: PosTable;
  isSelected?: boolean;
  onClick: () => void;
}

export const TableCard: React.FC<TableCardProps> = ({ table, isSelected = false, onClick }) => {
  const { primaryColor } = useRestaurantTheme();
  const isAvailable = table.status === 'available';
  const isReserved = table.status === 'reserved';
  const isOpenNoProduct = table.status === 'open';
  const isBillRequested = table.status === 'bill_requested';
  const isOccupied = table.status === 'occupied' || isBillRequested;

  const shapeClass = 
    table.shape === 'round' ? 'rounded-full aspect-square' :
    table.shape === 'rectangle' ? 'rounded-2xl aspect-[16/10]' :
    'rounded-2xl aspect-square';

  return (
    <div
      data-table-code={table.table_code}
      onClick={onClick}
      style={{
        backgroundColor: isSelected ? '#E9F4ED' : isBillRequested ? '#F0F9FF' : isReserved ? '#FFFBEB' : '#FFFFFF',
        borderColor: isSelected ? primaryColor : undefined
      }}
      className={`relative flex flex-col justify-between p-3.5 border transition-all cursor-pointer select-none shadow-sm hover:shadow-md active:scale-95 ${shapeClass} ${
        isSelected
          ? 'ring-4 shadow-md scale-[1.03] z-10'
          : isReserved
          ? 'border-amber-400 ring-2 ring-amber-300/60 hover:border-amber-500'
          : isOpenNoProduct
          ? 'border-sky-300 hover:border-sky-400'
          : isAvailable
          ? 'border-[#E0E3DF] hover:border-emerald-500/60'
          : isBillRequested
          ? 'bg-sky-50/80 border-sky-400 ring-2 ring-sky-400/50'
          : 'border-rose-300 hover:border-rose-400'
      }`}
    >
      {/* Top Header: Code & Capacity */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-lg sm:text-xl font-black text-[#242B28] tracking-wider">
            {table.table_code}
          </span>
          {table.merged_table_codes && table.merged_table_codes.length > 0 && (
            <span className="text-xs font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
              +{table.merged_table_codes.join(', ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 text-xs text-[#5E6964] font-bold">
          <Users className="w-4 h-4" />
          <span>{(isOccupied || isOpenNoProduct) && table.guest_count ? table.guest_count : table.capacity}</span>
        </div>
      </div>

      {/* Middle: Status details */}
      <div className="my-auto py-1">
        {isReserved ? (
          <div className="text-center space-y-0.5">
            <span className="text-xs sm:text-sm font-black text-amber-800 uppercase tracking-wider block">
              Reserved
            </span>
            <span className="text-xs font-black text-slate-900 truncate block">
              {table.upcoming_reservation?.clients?.name || 'Guest'}
            </span>
            <span className="text-[11px] font-bold text-amber-700 block">
              {String(table.upcoming_reservation?.reservation_time || '').substring(0, 5)} •{' '}
              {table.upcoming_reservation?.guest_count || table.capacity}p
            </span>
          </div>
        ) : isOpenNoProduct ? (
          <div className="text-center">
            <span className="text-sm font-black text-sky-700 uppercase tracking-wider block">
              Open
            </span>
            <span className="text-xs font-bold text-[#5E6964]">
              No Products
            </span>
            <span className="text-[11px] text-sky-600 block mt-0.5 font-semibold">
              Tap to Add Order
            </span>
          </div>
        ) : isAvailable ? (
          <div className="text-center">
            <span className="text-sm font-bold text-emerald-700 uppercase tracking-wider block">
              Available
            </span>
            <span className="text-xs text-[#5E6964] font-semibold">Tap to Open</span>
          </div>
        ) : (
          <div className="space-y-1 text-center">
            <span className="text-sm sm:text-base font-black uppercase tracking-wider block text-amber-800">
              OPEN
            </span>
            <div className="text-xs text-[#5E6964] font-bold truncate max-w-full">
              {table.assigned_waiter || 'Staff'}
            </div>
            {table.kitchen_readiness && (
              <div className="text-[11px] font-black uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300 inline-block mt-0.5">
                🍳 {table.kitchen_readiness}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom: Timer or Status indicator */}
      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-[#E0E3DF]">
        {isReserved ? (
          <>
            <span className="text-amber-800 font-bold text-[11px] truncate">
              {String(table.upcoming_reservation?.reservation_time || '').substring(0, 5)}
            </span>
            <span className="font-black uppercase px-2 py-0.5 rounded text-[10px] bg-amber-500 text-white">
              BOOKED
            </span>
          </>
        ) : isOpenNoProduct ? (
          <>
            <span className="text-[#5E6964] flex items-center gap-1 truncate max-w-[60%] font-semibold">
              <Clock className="w-3.5 h-3.5 text-sky-600 flex-shrink-0" />
              <span>{formatElapsedDuration(table.elapsed_minutes)}</span>
            </span>

            <span className="font-black uppercase px-2 py-0.5 rounded text-[10px] bg-sky-50 text-sky-700 border border-sky-200">
              OPEN
            </span>
          </>
        ) : isAvailable ? (
          <span className="text-[#5E6964] font-semibold text-xs">Seats {table.capacity}</span>
        ) : (
          <>
            <span className="text-[#5E6964] flex items-center gap-1 font-semibold">
              <Clock className="w-3.5 h-3.5 text-[#5E6964]" />
              <span>{formatElapsedDuration(table.elapsed_minutes)}</span>
            </span>

            <span className={`font-black uppercase px-2 py-0.5 rounded text-[10px] ${
              isBillRequested
                ? 'bg-sky-500 text-white font-black'
                : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}>
              {isBillRequested ? 'BILL' : 'OPEN'}
            </span>
          </>
        )}
      </div>
    </div>
  );
};
