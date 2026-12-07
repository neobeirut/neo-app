import React, { useEffect, useMemo, useState } from 'react';
import { Search, UserCheck, UtensilsCrossed, X, Loader2, RefreshCw } from 'lucide-react';
import {
  fetchStaffMealEmployees,
  type StaffMealEmployee,
} from '../services/staffMealService';

export interface StaffMealEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectEmployee: (employee: StaffMealEmployee) => void;
  selectedEmployee?: StaffMealEmployee | null;
  restaurantId?: string | null;
  branchName?: string | null;
}

export const StaffMealEmployeeModal: React.FC<StaffMealEmployeeModalProps> = ({
  isOpen,
  onClose,
  onSelectEmployee,
  selectedEmployee,
  restaurantId,
  branchName,
}) => {
  const [employees, setEmployees] = useState<StaffMealEmployee[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilterOnly, setBranchFilterOnly] = useState(false);

  const loadEmployees = async () => {
    setLoading(true);
    try {
      const list = await fetchStaffMealEmployees(restaurantId);
      setEmployees(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      loadEmployees();
    }
  }, [isOpen, restaurantId]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const bNorm = (branchName || '').trim().toLowerCase();

    return employees.filter((emp) => {
      if (branchFilterOnly && bNorm) {
        const empBranch = (emp.branch || '').trim().toLowerCase();
        if (empBranch && !empBranch.includes(bNorm) && !bNorm.includes(empBranch)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        (emp.position || '').toLowerCase().includes(q) ||
        (emp.department || '').toLowerCase().includes(q) ||
        (emp.branch || '').toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, branchFilterOnly, branchName]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-amber-200 overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-sm flex-shrink-0">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                Staff Meal — Select Employee
              </h3>
              <p className="text-xs text-amber-800 font-semibold mt-0.5">
                Select the employee as customer. Saved as Credit only (no cash payment).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-amber-100 hover:text-slate-900 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Branch Toggle */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employee by name, role, or branch..."
              autoFocus
              className="w-full pl-9 pr-9 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-500">
              {loading
                ? 'Loading employees...'
                : `${filteredEmployees.length} employee${filteredEmployees.length === 1 ? '' : 's'} available`}
            </span>
            <div className="flex items-center gap-2">
              {branchName && (
                <button
                  type="button"
                  onClick={() => setBranchFilterOnly((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg font-bold border transition-colors cursor-pointer ${
                    branchFilterOnly
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {branchName} Only
                </button>
              )}
              <button
                type="button"
                onClick={loadEmployees}
                disabled={loading}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                title="Refresh employee list"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Employee List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 min-h-[240px]">
          {loading && employees.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-2">
              <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
              <span className="text-sm font-bold">Loading employee directory...</span>
            </div>
          ) : filteredEmployees.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center px-4">
              <div className="text-3xl mb-2">👤</div>
              <div className="text-sm font-black text-slate-700">No employees found</div>
              <p className="text-xs text-slate-500 mt-1">
                {searchQuery
                  ? `No employee matches "${searchQuery}". Try another name.`
                  : 'No active employees found in the directory.'}
              </p>
            </div>
          ) : (
            filteredEmployees.map((emp) => {
              const isSelected =
                selectedEmployee &&
                (selectedEmployee.id === emp.id ||
                  selectedEmployee.name.toLowerCase() === emp.name.toLowerCase());
              const initials = emp.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase() || '')
                .join('');

              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => {
                    onSelectEmployee(emp);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
                      : 'bg-white border-slate-200 hover:bg-amber-50/50 hover:border-amber-300'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm flex-shrink-0 ${
                        isSelected
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {initials || 'EM'}
                    </div>
                    <div className="min-w-0">
                      <div className="font-black text-sm text-slate-900 truncate">
                        {emp.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        {emp.position && (
                          <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                            {emp.position}
                          </span>
                        )}
                        {emp.department && (
                          <span className="text-[11px] font-semibold text-slate-500">
                            • {emp.department}
                          </span>
                        )}
                        {emp.branch && (
                          <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            {emp.branch}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isSelected ? (
                    <span className="flex items-center gap-1 text-xs font-black text-amber-700 bg-amber-100 px-2.5 py-1 rounded-lg flex-shrink-0">
                      <UserCheck className="w-3.5 h-3.5" />
                      Selected
                    </span>
                  ) : (
                    <span className="text-xs font-black text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg flex-shrink-0">
                      Select
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-500">
            Required to place any Staff Meal order
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-black text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
