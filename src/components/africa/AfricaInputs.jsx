import React,{useEffect,useState}from'react';
import{getAfricaCountries,getAfricaSubdivisions,countryByCode,INTERNATIONAL_PHONE_PLACEHOLDER,regionLabels}from'@/lib/africaLocale';
import{subdivisionsForCountry}from'@/data/africaSubdivisions';

export function AfricaCountrySelect({value,onChange,className='',required=false,label='Country'}){
  const[rows,setRows]=useState([]);
  useEffect(()=>{getAfricaCountries().then(setRows).catch(()=>{})},[]);
  return <label className="block text-xs text-muted-foreground">{label}{required?' *':''}<select required={required} value={value||''} onChange={e=>onChange?.(e.target.value,countryByCode(rows,e.target.value))} className={`mt-1 w-full rounded-xl border border-border bg-background p-3 text-foreground ${className}`}><option value="">Select African country</option>{rows.map(c=><option key={c.iso2} value={c.iso2}>{c.name}</option>)}</select></label>
}

export function InternationalPhoneInput({value,onChange,country,className='',label='Phone / WhatsApp',required=false}){
  const prefix=country?.calling_code||'';
  return <label className="block text-xs text-muted-foreground">{label}{required?' *':''}<input required={required} type="tel" inputMode="tel" autoComplete="tel" value={value||''} onChange={e=>onChange?.(e.target.value)} placeholder={prefix?`${prefix} …`:INTERNATIONAL_PHONE_PLACEHOLDER} className={`mt-1 w-full rounded-xl border border-border bg-background p-3 text-foreground ${className}`}/><span className="mt-1 block text-[10px] text-muted-foreground">Use international format, for example {prefix?`${prefix}…`:'+233…, +254…, +232…, +27…'}.</span></label>
}

export function AfricaRegionFields({country,level1='',level2='',onLevel1,onLevel2,className=''}){
  const labels=regionLabels(country);
  const[fetched,setFetched]=useState([]);
  useEffect(()=>{let active=true;const code=country?.iso2;if(!code){setFetched([]);return()=>{active=false}};getAfricaSubdivisions(code).then(rows=>{if(active)setFetched(rows)}).catch(()=>{if(active)setFetched([])});return()=>{active=false}},[country?.iso2]);
  const subdivisions=fetched.length?fetched:subdivisionsForCountry(country?.iso2);
  return <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-xs text-muted-foreground">{labels.level1}
      {subdivisions.length>0?<select value={level1||''} onChange={e=>onLevel1?.(e.target.value)} className={`mt-1 w-full rounded-xl border border-border bg-background p-3 text-foreground ${className}`}><option value="">Select {String(labels.level1||'state / province').toLowerCase()}</option>{subdivisions.map(name=><option key={name} value={name}>{name}</option>)}</select>:<input value={level1||''} onChange={e=>onLevel1?.(e.target.value)} className={`mt-1 w-full rounded-xl border border-border bg-background p-3 text-foreground ${className}`}/>} 
    </label>
    <label className="text-xs text-muted-foreground">{labels.level2}<input value={level2||''} onChange={e=>onLevel2?.(e.target.value)} placeholder={`Enter ${String(labels.level2||'local area').toLowerCase()}`} className={`mt-1 w-full rounded-xl border border-border bg-background p-3 text-foreground ${className}`}/></label>
  </div>
}

export function CurrencySummary({country,currencyCode,onCurrency,className=''}){
  return <div className={`rounded-xl border border-border bg-secondary/30 p-3 text-xs text-muted-foreground ${className}`}><span>Currency: </span><b className="text-foreground">{currencyCode||country?.currency_code||'Set by organiser'}</b><span> · Time zone: </span><b className="text-foreground">{country?.default_timezone||'Set by organiser'}</b></div>
}
