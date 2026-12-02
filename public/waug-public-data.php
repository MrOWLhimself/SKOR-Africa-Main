<?php
declare(strict_types=1);
// Read-only projection. This is the browser-safe publishable key, never a service key.
function waug_public_data(string $section, array $filters = [], int $offset = 0): ?array {
 $endpoint='https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/rpc/waug_public_v1';
 $key='sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
 $body=json_encode(['p_section'=>$section,'p_filters'=>(object)$filters,'p_offset'=>max(0,$offset)],JSON_UNESCAPED_SLASHES);
 $response=false;
 if(function_exists('curl_init')){$h=curl_init($endpoint);curl_setopt_array($h,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>2,CURLOPT_TIMEOUT=>5,CURLOPT_HTTPHEADER=>['Content-Type: application/json','apikey: '.$key]]);$response=curl_exec($h);$status=curl_getinfo($h,CURLINFO_RESPONSE_CODE);curl_close($h);if($status!==200)return null;}
 elseif(ini_get('allow_url_fopen')){$context=stream_context_create(['http'=>['method'=>'POST','timeout'=>5,'header'=>"Content-Type: application/json\r\napikey: $key\r\n",'content'=>$body]]);$response=@file_get_contents($endpoint,false,$context);}
 $data=$response?json_decode($response,true):null;return is_array($data)&&array_key_exists('game',$data)?$data:null;
}
function waug_public_meta(string $path): ?array {
 $path=preg_replace('#^/competition/waug-2026#','/waug2026',$path);
 if(!preg_match('#^/waug2026(?:/([^/]+))?(?:/([^/]+))?/?$#',$path,$parts))return null;
 $section=$parts[1]??'home';$detail=$parts[2]??null;
 $labels=['home'=>'15th West African University Games','schedule'=>'Schedule','results'=>'Official results','live'=>'Live events','sports'=>'Sports','medals'=>'Medal table','institutions'=>'Institutions','athletes'=>'Athletes','records'=>'WAUG 2026 records','news'=>'News','about'=>'About the Games'];
 if(!isset($labels[$section])&&$section!=='events')return null;
 $title=$labels[$section]??'Games event';$type='website';$entity='page';$image='https://skor.africa/assets/waug2026/logo.png';$resolved=true;
 if($detail){
  $row=null;
  if(in_array($section,['athletes','events'])&&preg_match('/^[0-9a-f]{8}-[0-9a-f-]{27}$/i',$detail)){$data=waug_public_data($section==='events'?'event':$section,[$section==='events'?'event_id':'athlete_id'=>$detail]);$row=$data['rows'][0]??null;}
  elseif(in_array($section,['institutions','sports'])){$lookup=waug_public_data('lookup');foreach($lookup[$section]??[] as $item){if(($item['slug']??'')===$detail||($item['id']??'')===$detail){$row=$item;break;}}}
  if(!$row){$resolved=false;}else{$title=$row['full_name']??$row['name']??$row['title']??$title;if($section==='athletes'){$type='profile';$entity='athlete';$image=$row['photo_url']??$image;}elseif($section==='institutions'){$entity='institution';$image=$row['logo_url']??$image;}elseif($section==='events'){$entity='games_event';}}
 }
 return ['title'=>$title.' | WAUG 2026 | SKOR Africa','description'=>'WAUG 2026 at Obafemi Awolowo University, Ile-Ife, 2-12 October. Games schedules, official results, athletes, institutions and medals.','image'=>$image,'image_alt'=>$title,'url'=>'https://skor.africa'.rtrim($path,'/'),'type'=>$type,'entity_type'=>$entity,'waug_resolved'=>$resolved];
}
