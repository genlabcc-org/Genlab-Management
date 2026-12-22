import { handleEmployeePhoto } from '../server/employeePhotoApi.js'

export default function handler(req, res) {
  return handleEmployeePhoto(req, res)
}
