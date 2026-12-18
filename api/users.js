import { handleUsers } from '../server/usersApi.js'

export default function handler(req, res) {
  return handleUsers(req, res)
}
