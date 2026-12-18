import { handleFinance } from '../server/financeApi.js'

export default function handler(req, res) {
  return handleFinance(req, res)
}
