<?php
declare(strict_types=1);
require_once __DIR__.'/waug-public-data.php';
header('Content-Type: application/json; charset=UTF-8');header('Access-Control-Allow-Origin: *');header('X-Content-Type-Options: nosniff');
if(($_SERVER['REQUEST_METHOD']??'GET')!=='GET'){http_response_code(405);header('Allow: GET');echo '{"error":"Read-only feed"}';exit;}
$section=(string)($_GET['section']??'schedule');$allowed=['home','schedule','results','live','medals','athletes','institutions','records','sports','news','event','lookup','standings'];
if(!in_array($section,$allowed,true)){http_response_code(400);echo '{"error":"Unknown feed"}';exit;}
$filters=[];foreach(['sport_id','institution_id','athlete_id','event_id','venue_id','date','gender','status','medal_only','search'] as $key){if(isset($_GET[$key])&&is_string($_GET[$key]))$filters[$key]=substr($_GET[$key],0,100);}
$data=waug_public_data($section,$filters,(int)($_GET['offset']??0));
if($data===null){http_response_code(503);header('Cache-Control: no-store');echo '{"error":"Games information is temporarily unavailable"}';exit;}
header('Cache-Control: public, max-age='.($section==='live'?10:30));echo json_encode($data,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE);
