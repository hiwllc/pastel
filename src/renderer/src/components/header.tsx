import { MagnifyingGlass } from 'phosphor-react';

type Props = {
  title?: string
}

export function Header({ title = 'Bom Dia' }: Props) {
  return (
    <header className="w-full h-20 flex items-center justify-between px-10">
      {/* @todo get the user name */}
      <h3 className="font-medium text-pastel-400">{title}</h3>

      <form className='relative bg-pastel-200/50 rounded-2xl flex gap-2 items-center px-3 hover:bg-pastel-200 focus-within:bg-pastel-300'>
        <MagnifyingGlass size={14} className='text-pastel-400' />
        <input className='h-10 flex-1 text-xs font-medium text-pastel-400 focus-visible:outline-0 focus-visible:text-pastel-500' />
      </form>
    </header>
  )
}
