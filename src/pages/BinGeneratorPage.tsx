import CodeGeneratorPage from '../components/bin-generator/CodeGeneratorPage'
import BinGenerator from '../components/bin-generator/BinGenerator'
import { BIN_FORMAT } from '../lib/bin'
import { useCodeHistory } from '../lib/codeHistory'

/** Battery Identification Number generator. History is shared through Firestore (or this browser's localStorage without Firebase). */
export default function BinGeneratorPage() {
  const history = useCodeHistory(BIN_FORMAT)
  return (
    <CodeGeneratorPage
      title="BIN Generator"
      subtitle="Create, decode and track 25-character Battery Identification Numbers."
      history={history}
      renderGenerator={(onSeeAll) => <BinGenerator history={history} onSeeAll={onSeeAll} />}
    />
  )
}
