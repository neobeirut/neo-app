import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  ArrowRightLeft,
  UserCheck,
  Users,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Delete,
  ArrowLeft,
  CheckSquare,
  Square,
  Loader2,
  ArrowRight
} from 'lucide-react';
import {
  fetchBranchWaiters,
  fetchOpenTablesByWaiter,
  verifyWaiterPin,
  executeWaiterTableHandover,
  type WaiterStaffOption,
  type HandoverTableSummary
} from '../services/waiterHandoverService';

interface WaiterHandoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurantId: string;
  branchId: string;
  branchName: string;
  currentUser: {
    id?: string;
    name: string;
    role?: string;
  };
  onSuccess?: (result: {
    direction: 'handover_out' | 'takeover_in';
    fromWaiterName: string;
    toWaiterName: string;
    transferredCount: number;
  }) => void;
}

type HandoverMode = 'handover_out' | 'takeover_in';
type ModalStep = 'select' | 'approve_pin' | 'done';

export const WaiterHandoverModal: React.FC<WaiterHandoverModalProps> = ({
  isOpen,
  onClose,
  restaurantId,
  branchId,
  branchName,
  currentUser,
  onSuccess
}) => {
  const [mode, setMode] = useState<HandoverMode>('handover_out');
  const [step, setStep] = useState<ModalStep>('select');

  const [loading, setLoading] = useState(false);
  const [staffList, setStaffList] = useState<WaiterStaffOption[]>([]);
  const [byWaiter, setByWaiter] = useState<Record<string, HandoverTableSummary[]>>({});

  // Selected counterparty waiter
  // In handover_out: target receiving waiter
  // In takeover_in: source waiter whose tables we are requesting
  const [selectedStaff, setSelectedStaff] = useState<WaiterStaffOption | null>(null);
  const [selectedSourceWaiterName, setSelectedSourceWaiterName] = useState<string>('');

  // Selected table keys (defaults to ALL tables of the source waiter)
  const [selectedTableKeys, setSelectedTableKeys] = useState<Set<string>>(new Set());

  // PIN Approval step state
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const currentNameNorm = (currentUser?.name || '').trim().toLowerCase();

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [staff, tablesData] = await Promise.all([
        fetchBranchWaiters(restaurantId),
        fetchOpenTablesByWaiter(branchId)
      ]);
      setStaffList(staff);
      setByWaiter(tablesData.byWaiter);

      // Default tab: if current waiter has open tables, start on 'handover_out',
      // otherwise start on 'takeover_in' so incoming waiters see tables to take over immediately.
      const myKey = Object.keys(tablesData.byWaiter).find(
        w => w.trim().toLowerCase() === currentNameNorm
      );
      const myCount = myKey ? (tablesData.byWaiter[myKey]?.length || 0) : 0;
      setMode(myCount > 0 ? 'handover_out' : 'takeover_in');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load open tables and staff.');
    } finally {
      setLoading(false);
    }
  }, [restaurantId, branchId, currentNameNorm]);

  useEffect(() => {
    if (isOpen) {
      setStep('select');
      setSelectedStaff(null);
      setSelectedSourceWaiterName('');
      setSelectedTableKeys(new Set());
      setPin('');
      setErrorMsg('');
      setSuccessMsg('');
      setSubmitting(false);
      loadData();
    }
  }, [isOpen, loadData]);

  // Tables owned by the currently logged-in waiter
  const myTables = useMemo(() => {
    const matchedKey = Object.keys(byWaiter).find(
      w => w.trim().toLowerCase() === currentNameNorm
    );
    return matchedKey ? byWaiter[matchedKey] : [];
  }, [byWaiter, currentNameNorm]);

  // Other waiters who currently have open tables (for takeover_in mode)
  const otherWaitersWithTables = useMemo(() => {
    return Object.entries(byWaiter)
      .filter(([wName, list]) => wName.trim().toLowerCase() !== currentNameNorm && list.length > 0)
      .map(([wName, list]) => {
        const staffMatch = staffList.find(
          s => s.name.trim().toLowerCase() === wName.trim().toLowerCase()
        );
        return {
          name: wName,
          staffId: staffMatch?.id || null,
          role: staffMatch?.role || 'waiter',
          tables: list,
          totalBill: list.reduce((acc, t) => acc + (t.totalBill || 0), 0)
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [byWaiter, currentNameNorm, staffList]);

  // Eligible receiving waiters (for handover_out mode, exclude current user)
  const receivingWaiters = useMemo(() => {
    return staffList.filter(s => {
      if (currentUser?.id && String(s.id) === String(currentUser.id)) return false;
      if (s.name.trim().toLowerCase() === currentNameNorm) return false;
      return true;
    });
  }, [staffList, currentUser?.id, currentNameNorm]);

  // Active candidate tables based on current mode & selection
  const candidateTables = useMemo(() => {
    if (mode === 'handover_out') {
      return myTables;
    }
    if (!selectedSourceWaiterName) return [];
    return byWaiter[selectedSourceWaiterName] || [];
  }, [mode, myTables, selectedSourceWaiterName, byWaiter]);

  // Auto-select all candidate tables whenever mode or source waiter changes
  useEffect(() => {
    setSelectedTableKeys(new Set(candidateTables.map(t => t.key)));
  }, [candidateTables]);

  const selectedTables = useMemo(
    () => candidateTables.filter(t => selectedTableKeys.has(t.key)),
    [candidateTables, selectedTableKeys]
  );

  // Determine From Waiter, To Waiter, and Required Approver
  const transferPlan = useMemo(() => {
    if (mode === 'handover_out') {
      if (!selectedStaff || selectedTables.length === 0) return null;
      return {
        fromWaiter: { id: currentUser?.id || null, name: currentUser.name },
        toWaiter: { id: selectedStaff.id, name: selectedStaff.name },
        approver: { id: selectedStaff.id, name: selectedStaff.name },
        approvalPrompt: `${selectedStaff.name} must enter their PIN to accept ${selectedTables.length} table${selectedTables.length === 1 ? '' : 's'} from ${currentUser.name}.`
      };
    } else {
      if (!selectedSourceWaiterName || selectedTables.length === 0) return null;
      const sourceMatch = otherWaitersWithTables.find(w => w.name === selectedSourceWaiterName);
      return {
        fromWaiter: { id: sourceMatch?.staffId || null, name: selectedSourceWaiterName },
        toWaiter: { id: currentUser?.id || null, name: currentUser.name },
        approver: { id: sourceMatch?.staffId || null, name: selectedSourceWaiterName },
        approvalPrompt: `${selectedSourceWaiterName} must enter their PIN to approve transferring ${selectedTables.length} table${selectedTables.length === 1 ? '' : 's'} to ${currentUser.name}.`
      };
    }
  }, [mode, selectedStaff, selectedSourceWaiterName, selectedTables, currentUser, otherWaitersWithTables]);

  const toggleTableKey = (key: string) => {
    setSelectedTableKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleProceedToPin = () => {
    setErrorMsg('');
    if (!transferPlan) {
      setErrorMsg(
        mode === 'handover_out'
          ? 'Select at least one table and a receiving waiter.'
          : 'Select a waiter and at least one table to take over.'
      );
      return;
    }
    setPin('');
    setStep('approve_pin');
  };

  const handleDigit = useCallback((d: string) => {
    setErrorMsg('');
    setPin(prev => (prev.length >= 8 ? prev : prev + d));
  }, []);

  const handleBackspace = useCallback(() => {
    setErrorMsg('');
    setPin(prev => prev.slice(0, -1));
  }, []);

  const handleClearPin = useCallback(() => {
    setPin('');
    setErrorMsg('');
  }, []);

  const handleVerifyAndExecute = useCallback(async () => {
    if (!transferPlan || submitting) return;
    if (pin.length < 3) {
      setErrorMsg(`Please enter ${transferPlan.approver.name}'s PIN (at least 3 digits).`);
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const pinRes = await verifyWaiterPin(restaurantId, transferPlan.approver, pin);
      if (!pinRes.success || !pinRes.verifiedUser) {
        setErrorMsg(pinRes.error || 'PIN verification failed.');
        setPin('');
        setSubmitting(false);
        return;
      }

      const execRes = await executeWaiterTableHandover({
        restaurantId,
        branchId,
        branchName,
        direction: mode,
        fromWaiter: transferPlan.fromWaiter,
        toWaiter: transferPlan.toWaiter,
        initiator: {
          id: currentUser?.id || null,
          name: currentUser.name,
          role: currentUser.role || 'waiter'
        },
        approver: pinRes.verifiedUser,
        tables: selectedTables
      });

      if (!execRes.success) {
        setErrorMsg(execRes.error || 'Failed to transfer tables.');
        setSubmitting(false);
        return;
      }

      setSuccessMsg(
        `Transferred ${execRes.transferredCount} table${execRes.transferredCount === 1 ? '' : 's'} from ${transferPlan.fromWaiter.name} to ${transferPlan.toWaiter.name} (approved by ${pinRes.verifiedUser.name}).`
      );
      setStep('done');

      onSuccess?.({
        direction: mode,
        fromWaiterName: transferPlan.fromWaiter.name,
        toWaiterName: transferPlan.toWaiter.name,
        transferredCount: execRes.transferredCount
      });

      setTimeout(() => {
        onClose();
      }, 1400);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unexpected error during table handover.');
      setPin('');
      setSubmitting(false);
    }
  }, [transferPlan, submitting, pin, restaurantId, branchId, branchName, mode, currentUser, selectedTables, onSuccess, onClose]);

  // Auto-submit when PIN reaches 4 digits
  useEffect(() => {
    if (step === 'approve_pin' && pin.length === 4 && !submitting) {
      handleVerifyAndExecute();
    }
  }, [step, pin, submitting, handleVerifyAndExecute]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 select-none font-sans">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#1e5c4f] border border-emerald-200 flex items-center justify-center shadow-xs">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 tracking-tight">
                Shift Handover — Transfer Tables Between Waiters
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Logged in as <strong className="text-slate-800">{currentUser.name}</strong> • Both waiters must confirm via PIN
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs (visible in step === 'select') */}
        {step === 'select' && (
          <div className="px-5 pt-4 pb-2 bg-white border-b border-slate-100 shrink-0">
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setMode('handover_out');
                  setErrorMsg('');
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer ${
                  mode === 'handover_out'
                    ? 'bg-white text-[#1e5c4f] shadow-sm border border-emerald-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>Hand Over My Tables ({myTables.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('takeover_in');
                  setErrorMsg('');
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer ${
                  mode === 'takeover_in'
                    ? 'bg-white text-indigo-700 shadow-sm border border-indigo-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Take Over From Waiter ({otherWaitersWithTables.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-7 h-7 animate-spin text-[#1e5c4f]" />
              <span className="text-xs font-bold">Loading active tables and staff...</span>
            </div>
          ) : step === 'done' ? (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-lg font-black text-slate-900">Tables Transferred!</h3>
              <p className="text-sm text-slate-600 max-w-md font-medium">{successMsg}</p>
            </div>
          ) : step === 'select' ? (
            <>
              {mode === 'handover_out' ? (
                <div className="space-y-4">
                  {/* Outgoing: My Open Tables */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-black uppercase tracking-wider text-slate-600">
                        1. Your Open Tables ({selectedTables.length}/{myTables.length} selected)
                      </label>
                      {myTables.length > 0 && (
                        <div className="flex items-center gap-2 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setSelectedTableKeys(new Set(myTables.map(t => t.key)))}
                            className="text-[#1e5c4f] hover:underline cursor-pointer"
                          >
                            Select All
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={() => setSelectedTableKeys(new Set())}
                            className="text-slate-500 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>

                    {myTables.length === 0 ? (
                      <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 font-semibold">
                        You currently have no open tables to hand over.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {myTables.map(tbl => {
                          const isChecked = selectedTableKeys.has(tbl.key);
                          return (
                            <button
                              key={tbl.key}
                              type="button"
                              onClick={() => toggleTableKey(tbl.key)}
                              className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                                isChecked
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950 shadow-2xs'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-black text-sm truncate">Table {tbl.tableCode.replace(/^T/i, '')}</div>
                                <div className="text-[11px] text-slate-500 font-semibold">
                                  {tbl.guestCount}p • ${tbl.totalBill.toFixed(2)}
                                </div>
                              </div>
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 text-[#1e5c4f] shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-300 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Outgoing: Pick Receiving Waiter */}
                  {myTables.length > 0 && (
                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-600 mb-2">
                        2. Select New Waiter Receiving Your Tables
                      </label>
                      {receivingWaiters.length === 0 ? (
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                          No other active staff members found.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {receivingWaiters.map(w => {
                            const isPicked = selectedStaff?.id === w.id;
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() => setSelectedStaff(w)}
                                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                                  isPicked
                                    ? 'bg-[#1e5c4f] text-white border-[#1e5c4f] shadow-md'
                                    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
                                }`}
                              >
                                <div className="font-black text-sm truncate">{w.name}</div>
                                <div className={`text-[10px] font-bold uppercase ${isPicked ? 'text-emerald-100' : 'text-slate-400'}`}>
                                  {w.role}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Incoming: Pick Waiter X who has open tables */}
                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider text-slate-600 mb-2">
                      1. Select Waiter to Take Over Tables From
                    </label>
                    {otherWaitersWithTables.length === 0 ? (
                      <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 font-semibold">
                        No other waiters currently have open tables in {branchName}.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {otherWaitersWithTables.map(w => {
                          const isPicked = selectedSourceWaiterName === w.name;
                          return (
                            <button
                              key={w.name}
                              type="button"
                              onClick={() => setSelectedSourceWaiterName(w.name)}
                              className={`p-3 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                                isPicked
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                                  : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-black text-sm truncate">{w.name}</div>
                                <div className={`text-[11px] font-semibold ${isPicked ? 'text-indigo-100' : 'text-slate-500'}`}>
                                  {w.tables.length} open table{w.tables.length === 1 ? '' : 's'} • ${w.totalBill.toFixed(2)}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-xs font-black ${
                                  isPicked ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                }`}
                              >
                                {w.tables.length}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Incoming: Tables of Waiter X */}
                  {selectedSourceWaiterName && candidateTables.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-black uppercase tracking-wider text-slate-600">
                          2. Tables to Transfer to {currentUser.name} ({selectedTables.length}/{candidateTables.length})
                        </label>
                        <div className="flex items-center gap-2 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setSelectedTableKeys(new Set(candidateTables.map(t => t.key)))}
                            className="text-indigo-700 hover:underline cursor-pointer"
                          >
                            Select All
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={() => setSelectedTableKeys(new Set())}
                            className="text-slate-500 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {candidateTables.map(tbl => {
                          const isChecked = selectedTableKeys.has(tbl.key);
                          return (
                            <button
                              key={tbl.key}
                              type="button"
                              onClick={() => toggleTableKey(tbl.key)}
                              className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                                isChecked
                                  ? 'bg-indigo-50 border-indigo-300 text-indigo-950 shadow-2xs'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-black text-sm truncate">Table {tbl.tableCode.replace(/^T/i, '')}</div>
                                <div className="text-[11px] text-slate-500 font-semibold">
                                  {tbl.guestCount}p • ${tbl.totalBill.toFixed(2)}
                                </div>
                              </div>
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-300 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            /* STEP 2: PIN APPROVAL BY THE OTHER WAITER */
            transferPlan && (
              <div className="max-w-sm mx-auto space-y-4">
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                  <div className="flex items-center gap-2 text-amber-900 font-black text-xs uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4 text-amber-700" />
                    <span>Waiter PIN Approval Required</span>
                  </div>
                  <p className="text-xs text-amber-900 font-semibold leading-relaxed">
                    {transferPlan.approvalPrompt}
                  </p>
                  <div className="pt-2 border-t border-amber-200/80 flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>{transferPlan.fromWaiter.name}</span>
                    <ArrowRight className="w-4 h-4 text-amber-700" />
                    <span>{transferPlan.toWaiter.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 font-semibold">
                    Tables: {selectedTables.map(t => t.tableCode).join(', ')}
                  </div>
                </div>

                {/* PIN Dots */}
                <div className="flex flex-col items-center gap-1.5">
                  <span className="text-xs font-black text-slate-700">
                    Enter PIN for <span className="text-[#1e5c4f]">{transferPlan.approver.name}</span>
                  </span>
                  <div className="flex items-center justify-center gap-3 py-2">
                    {[0, 1, 2, 3].map(i => (
                      <div
                        key={i}
                        className={`w-4 h-4 rounded-full border-2 transition-all ${
                          pin.length > i
                            ? 'bg-[#1e5c4f] border-[#1e5c4f] scale-110'
                            : 'bg-slate-100 border-slate-300'
                        }`}
                      />
                    ))}
                    {pin.length > 4 && (
                      <span className="text-xs font-black text-[#1e5c4f]">+{pin.length - 4}</span>
                    )}
                  </div>
                </div>

                {/* Touch Numeric Keypad */}
                <div className="grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
                    <button
                      key={d}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDigit(d)}
                      className="h-12 rounded-xl bg-slate-50 hover:bg-slate-100 active:scale-95 border border-slate-200 text-lg font-black text-slate-900 transition cursor-pointer disabled:opacity-40"
                    >
                      {d}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleClearPin}
                    className="h-12 rounded-xl bg-rose-50 hover:bg-rose-100 active:scale-95 border border-rose-200 text-xs font-black text-rose-700 transition cursor-pointer disabled:opacity-40"
                  >
                    CLEAR
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDigit('0')}
                    className="h-12 rounded-xl bg-slate-50 hover:bg-slate-100 active:scale-95 border border-slate-200 text-lg font-black text-slate-900 transition cursor-pointer disabled:opacity-40"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleBackspace}
                    className="h-12 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 border border-slate-200 flex items-center justify-center text-slate-700 transition cursor-pointer disabled:opacity-40"
                  >
                    <Delete className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setStep('select');
                      setPin('');
                      setErrorMsg('');
                    }}
                    className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting || pin.length < 3}
                    onClick={handleVerifyAndExecute}
                    className="flex-1 py-3 rounded-xl bg-[#1e5c4f] hover:bg-[#16473D] text-white text-xs font-black flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-md"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying & Transferring...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Approve & Transfer</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          )}
        </div>

        {/* Footer for Step 1 */}
        {step === 'select' && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!transferPlan}
              onClick={handleProceedToPin}
              className="px-5 py-2.5 rounded-xl bg-[#1e5c4f] hover:bg-[#16473D] text-white text-xs font-black flex items-center gap-2 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-md"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {transferPlan
                  ? `Request ${transferPlan.approver.name}'s PIN Approval (${selectedTables.length})`
                  : 'Select Waiter & Tables'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
