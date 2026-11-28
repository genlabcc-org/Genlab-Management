import { useNavigate } from 'react-router-dom'
import { Hammer } from 'lucide-react'
import Button from '../../components/common/Button/Button.jsx'
import EmptyState from '../../components/common/EmptyState/EmptyState.jsx'
import styles from './ComingSoonPage.module.css'

function ComingSoonPage() {
  const navigate = useNavigate()
  return (
    <div className={styles.page}>
      <EmptyState
        icon={Hammer}
        title="This section is on the way"
        description="We're still building this part of GenLab Management. Check back soon."
        action={<Button onClick={() => navigate('/')}>Back to dashboard</Button>}
      />
    </div>
  )
}

export default ComingSoonPage
