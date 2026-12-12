'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Ps5AdminManager } from '../../../components/admin/Ps5AdminManager';

export default function AdminV2Ps5AktionPage() {
  return (
    <div className="space-y-4 p-4 pt-6 lg:p-0">
      <Link
        href="/admin-v2/marketing"
        className="inline-flex items-center gap-1.5 text-sm font-bold text-[#8A6C4C] no-underline hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Назад в Маркетинг
      </Link>
      <Ps5AdminManager />
    </div>
  );
}
