import { Pipe, PipeTransform } from '@angular/core';
import { fold } from '../services/text';

@Pipe({ name: 'filter' })
export class FilterPipe implements PipeTransform {

  transform(array: any, args?: any): any {
    var list=[];
    // A search that came in the address is there before the list arrives.
    if(!array || args===undefined || args.length ==0) return array;
    
    //START FILTER EVERYWHERE (accents and case do not count)
    const wanted = fold(args);
    for (let i = 0; i < array.length; i++) {
      //console.log(array[i])
      var c = 0;//conteo
      var s = false;
      Object.values(array[i]).forEach(p=>{
        if(p!=null){
          if(fold(p).includes(wanted)){
            c++;
          }
        }
        
      })

      if(c>0&&s==false){
        list.push(array[i]);
        c++;
        s=true;
      }
    }
    return list;
  }

}
