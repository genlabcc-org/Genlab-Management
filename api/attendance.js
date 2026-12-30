import { handleAttendance } from '../server/attendanceApi.js'

export default function handler(req, res) {
  return handleAttendance(req, res)
}
