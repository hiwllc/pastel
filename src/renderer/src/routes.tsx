import { Route } from 'react-router-dom'
import { Router } from '../../shared/electron-router'
import App from './App'

export function AppRoutes(): React.JSX.Element {
  return <Router main={<Route path="/" element={<App />} />} />
}
