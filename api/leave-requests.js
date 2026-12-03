import { handleLeaveRequests } from '../server/leaveRequestsApi.js'

export default function handler(req, res) {
  return handleLeaveRequests(req, res)
}
