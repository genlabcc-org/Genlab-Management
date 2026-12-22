import { handlePush } from '../server/pushApi.js'

export default function handler(req, res) {
  return handlePush(req, res)
}
