import {expect,it} from "vitest"
import {parseTrack,validTrack} from "./CueEditor"
it("preserves SRT boundaries, multi-line captions and gaps",()=>{
 const cues=parseTrack("1\r\n00:00:00,000 --> 00:00:00,400\r\nhello\r\nworld\r\n\r\n2\r\n00:00:00,500 --> 00:00:01,000\r\nend")
 expect(cues[0]).toEqual({start_ms:0,end_ms:400,text:"hello\nworld"})
 expect(validTrack(cues,1)).toBe(true)
 expect(validTrack(cues,0.99)).toBe(false)
 expect(validTrack([...cues,cues[0]],3)).toBe(false)
})
