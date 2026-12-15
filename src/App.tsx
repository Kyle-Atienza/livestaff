import { Navigate, Route, Routes } from 'react-router-dom'
import JoinPage from '@/pages/JoinPage'
import StudentPage from '@/pages/StudentPage'
import TeacherPage from '@/pages/TeacherPage'

export default function App() {
  return (
    <Routes>
      <Route path="/teacher" element={<TeacherPage />} />
      <Route path="/join" element={<JoinPage />} />
      <Route path="/room/:code" element={<StudentPage />} />
      {/* Anyone who types just the address is a student: the teacher goes to /teacher on purpose. */}
      <Route path="*" element={<Navigate to="/join" replace />} />
    </Routes>
  )
}
