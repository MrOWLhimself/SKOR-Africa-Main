import { publicImageUrl } from '@/lib/publicImageUrl';
import React from 'react';
export const SKOR_DEFAULT_AVATAR='/icon-192.png';
export default function SkorProfileImage({src,alt='',className='',...props}){return <img src={publicImageUrl(src)||SKOR_DEFAULT_AVATAR} alt={alt} className={className} onError={e=>{if(!e.currentTarget.src.endsWith(SKOR_DEFAULT_AVATAR)) e.currentTarget.src=SKOR_DEFAULT_AVATAR}} {...props}/>}
