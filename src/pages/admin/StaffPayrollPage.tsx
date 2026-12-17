import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  CheckCircle2,
  XCircle,
  Clock,
  IndianRupee,
  CalendarDays,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

interface StaffMember {
  id: string;
  full_name: string;
  phone: string | null;
  role: string;
  monthly_salary: number;
  joining_date: string;
  is_active: boolean;
}

interface AttendanceRow {
  id: string;
  staff_id: string;
  attendance_date: string;
  status: 'present' | 'half_day' | 'absent' | 'leave';
}

interface AdvanceRow {
  id: string;
  staff_id: string;
  amount: number;
  advance_date: string;
  note: string | null;
}

export const StaffPayrollPage: React.FC = () => {
  const { activeOrg, activeOutlet } = useTenant();
  const [tab, setTab] = useState<'attendance' | 'payroll' | 'roster'>('attendance');
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [advances, setAdvances] = useState<AdvanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add Staff Form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('chef');
  const [salary, setSalary] = useState('');

  // Advance Form
  const [advStaffId, setAdvStaffId] = useState('');
  const [advAmount, setAdvAmount] = useState('');
  const [advNote, setAdvNote] = useState('');

  const loadData = useCallback(async () => {
    if (!activeOutlet?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const monthStart = `${selectedMonth}-01`;
    const nextMonthDate = new Date(`${selectedMonth}-01T00:00:00`);
    nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);
    const monthEnd = nextMonthDate.toISOString().slice(0, 10);

    const [staffRes, attRes, advRes] = await Promise.all([
      supabase
        .from('staff_members')
        .select('*')
        .eq('outlet_id', activeOutlet.id)
        .order('full_name'),
      supabase
        .from('staff_attendance')
        .select('id, staff_id, attendance_date, status')
        .eq('outlet_id', activeOutlet.id)
        .gte('attendance_date', monthStart)
        .lt('attendance_date', monthEnd),
      supabase
        .from('staff_advances')
        .select('id, staff_id, amount, advance_date, note')
        .eq('outlet_id', activeOutlet.id)
        .gte('advance_date', monthStart)
        .lt('advance_date', monthEnd),
    ]);

    if (staffRes.data) setStaff(staffRes.data as StaffMember[]);
    if (attRes.data) setAttendance(attRes.data as AttendanceRow[]);
    if (advRes.data) setAdvances(advRes.data as AdvanceRow[]);
    setLoading(false);
  }, [activeOutlet?.id, selectedMonth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !activeOutlet || !fullName.trim()) return;
    setStatusMsg(null);

    const { error } = await supabase.from('staff_members').insert({
      organization_id: activeOrg.id,
      outlet_id: activeOutlet.id,
      full_name: fullName.trim(),
      phone: phone.trim() || null,
      role,
      monthly_salary: Number(salary || 0),
    });

    if (error) {
      setStatusMsg(`Error: ${error.message}`);
      return;
    }

    setFullName('');
    setPhone('');
    setSalary('');
    setStatusMsg('Staff member added.');
    await loadData();
  };

  const handleMarkAttendance = async (
    staffId: string,
    status: 'present' | 'half_day' | 'absent' | 'leave'
  ) => {
    if (!activeOrg || !activeOutlet) return;
    const { error } = await supabase.from('staff_attendance').upsert(
      {
        organization_id: activeOrg.id,
        outlet_id: activeOutlet.id,
        staff_id: staffId,
        attendance_date: selectedDate,
        status,
      },
      { onConflict: 'staff_id,attendance_date' }
    );
    if (error) {
      setStatusMsg(`Attendance Error: ${error.message}`);
      return;
    }
    await loadData();
  };

  const handleAddAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !activeOutlet || !advStaffId || Number(advAmount) <= 0) return;

    const { error } = await supabase.from('staff_advances').insert({
      organization_id: activeOrg.id,
      outlet_id: activeOutlet.id,
      staff_id: advStaffId,
      amount: Number(advAmount),
      advance_date: selectedDate,
      note: advNote.trim() || null,
    });
    if (error) {
      setStatusMsg(`Advance Error: ${error.message}`);
      return;
    }
    setAdvAmount('');
    setAdvNote('');
    setStatusMsg('Salary advance recorded.');
    await loadData();
  };

  const handleDeleteStaff = async (id: string) => {
    await supabase.from('staff_members').delete().eq('id', id);
    await loadData();
  };

  const payrollSummary = useMemo(() => {
    return staff.map((member) => {
      const memberAtt = attendance.filter((a) => a.staff_id === member.id);
      const presentDays = memberAtt.filter((a) => a.status === 'present').length;
      const halfDays = memberAtt.filter((a) => a.status === 'half_day').length;
      const absentDays = memberAtt.filter((a) => a.status === 'absent').length;
      const paidDays = presentDays + halfDays * 0.5;
      const perDay = Number(member.monthly_salary || 0) / 30;
      const earned = Math.round(paidDays * perDay);
      const totalAdvances = advances
        .filter((a) => a.staff_id === member.id)
        .reduce((sum, a) => sum + Number(a.amount || 0), 0);
      const netPayable = Math.max(0, earned - totalAdvances);

      return {
        ...member,
        presentDays,
        halfDays,
        absentDays,
        paidDays,
        earned,
        totalAdvances,
        netPayable,
      };
    });
  }, [staff, attendance, advances]);

  const totalNetPayroll = payrollSummary.reduce((s, r) => s + r.netPayable, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff &amp; Payroll</h1>
          <p className="text-sm text-slate-500">
            Track daily attendance, salary advances, and monthly net payroll for {activeOutlet?.name ?? 'this outlet'}.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-slate-100 p-1 text-xs font-bold">
          {(['attendance', 'payroll', 'roster'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3.5 py-2 capitalize transition ${
                tab === t ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              {t === 'attendance' ? 'Daily Attendance' : t === 'payroll' ? 'Monthly Payroll' : 'Staff Roster'}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {statusMsg}
        </div>
      )}

      {tab === 'attendance' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <CalendarDays className="h-4 w-4 text-orange-600" />
              Mark Attendance
            </div>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setSelectedMonth(e.target.value.slice(0, 7));
              }}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold"
            />
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">Loading staff...</div>
          ) : staff.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
              No staff added yet. Switch to <strong>Staff Roster</strong> to add your team.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {staff.map((m) => {
                const todayRow = attendance.find(
                  (a) => a.staff_id === m.id && a.attendance_date === selectedDate
                );
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{m.full_name}</div>
                      <div className="text-xs uppercase text-slate-500">
                        {m.role} • ₹{Number(m.monthly_salary).toLocaleString('en-IN')}/mo
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'present', label: 'Present', icon: CheckCircle2, active: 'bg-emerald-600 text-white border-emerald-600' },
                          { id: 'half_day', label: 'Half Day', icon: Clock, active: 'bg-amber-500 text-white border-amber-500' },
                          { id: 'absent', label: 'Absent', icon: XCircle, active: 'bg-red-600 text-white border-red-600' },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const isActive = todayRow?.status === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleMarkAttendance(m.id, opt.id)}
                            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                              isActive
                                ? opt.active
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'payroll' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Month</span>
                <IndianRupee className="h-4 w-4 text-orange-600" />
              </div>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="mt-2 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold"
              />
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-2xs">
              <div className="text-xs font-semibold text-emerald-800">Estimated Net Payroll</div>
              <div className="mt-1 text-2xl font-black text-emerald-900">
                ₹{totalNetPayroll.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Record Advance Form */}
          <form
            onSubmit={handleAddAdvance}
            className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-4"
          >
            <select
              required
              value={advStaffId}
              onChange={(e) => setAdvStaffId(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            >
              <option value="">Select Staff for Advance...</option>
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name}
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              min="1"
              value={advAmount}
              onChange={(e) => setAdvAmount(e.target.value)}
              placeholder="Advance ₹"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <input
              type="text"
              value={advNote}
              onChange={(e) => setAdvNote(e.target.value)}
              placeholder="Note (optional)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
            >
              <Wallet className="h-3.5 w-3.5 text-orange-400" />
              Record Advance
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3 text-right">Monthly Salary</th>
                  <th className="px-4 py-3 text-right">Paid Days</th>
                  <th className="px-4 py-3 text-right">Earned</th>
                  <th className="px-4 py-3 text-right">Advances</th>
                  <th className="px-4 py-3 text-right">Net Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payrollSummary.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {row.full_name}
                      <span className="ml-2 text-[10px] font-semibold uppercase text-slate-400">
                        {row.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">₹{Number(row.monthly_salary).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-semibold">{row.paidDays}</td>
                    <td className="px-4 py-3 text-right">₹{row.earned.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right text-red-600 font-semibold">
                      -₹{row.totalAdvances.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-black text-emerald-700">
                      ₹{row.netPayable.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'roster' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddStaff}
            className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:grid-cols-5"
          >
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full Name *"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            >
              <option value="chef">Chef</option>
              <option value="captain">Captain / Waiter</option>
              <option value="cashier">Cashier</option>
              <option value="rider">Delivery Rider</option>
              <option value="helper">Kitchen Helper</option>
              <option value="manager">Outlet Manager</option>
            </select>
            <input
              type="number"
              required
              min="0"
              value={salary}
              onChange={(e) => setSalary(e.target.value)}
              placeholder="Monthly Salary ₹"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-orange-700"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Staff
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-2xs">
            {staff.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">No staff members added yet.</div>
            ) : (
              staff.map((m) => (
                <div key={m.id} className="flex items-center justify-between px-5 py-3.5">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{m.full_name}</div>
                    <div className="text-xs text-slate-500">
                      <span className="uppercase font-semibold">{m.role}</span> •{' '}
                      {m.phone || 'No phone'} • ₹{Number(m.monthly_salary).toLocaleString('en-IN')}/mo
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteStaff(m.id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Remove Staff"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};