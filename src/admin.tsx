import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router'
import { LeadsPage } from '@/pages/admin/LeadsPage'
import { LeadDetailPage } from '@/pages/admin/LeadDetailPage'
import { SellerLeadsPage } from '@/pages/admin/SellerLeadsPage'
import { SellerLeadDetailPage } from '@/pages/admin/SellerLeadDetailPage'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <Routes>
      <Route path="/admin" element={<LeadsPage />} />
      <Route path="/admin/leads/:id" element={<LeadDetailPage />} />
      <Route path="/admin/vendedores" element={<SellerLeadsPage />} />
      <Route path="/admin/vendedores/:id" element={<SellerLeadDetailPage />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  </BrowserRouter>,
)
