import type { Metadata } from 'next'
import './globals.css'
export const metadata:Metadata={title:'Leste Ferro | Gestão Industrial',description:'Gestão integrada de obras, fabricação e custos.'}
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}
