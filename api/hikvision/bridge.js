import { handleDevice } from '../../server/deviceApi.js'

export default function handler(req, res) {
  return handleDevice(req, res)
}
