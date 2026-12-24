import CodeGeneratorPage from '../components/bin-generator/CodeGeneratorPage'
import MinGenerator from '../components/bin-generator/MinGenerator'
import { MIN_FORMAT } from '../lib/min'
import { useCodeHistory } from '../lib/codeHistory'

/** Module Identification Number generator. History is shared through Firestore (or this browser's localStorage without Firebase). */
export default function MinGeneratorPage() {
  const history = useCodeHistory(MIN_FORMAT)
  return (
    <CodeGeneratorPage
      title="MIN Generator"
      subtitle="Create, decode and track 19-character Module Identification Numbers."
      history={history}
      renderGenerator={(onSeeAll) => <MinGenerator history={history} onSeeAll={onSeeAll} />}
    />
  )
}
